import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { buildApprovalSignature } from "@/lib/document-signature";
import { getSignedUrl } from "@/lib/media";
import { formatDate, formatDateTime } from "@/lib/utils";
import { LOAN_STATUS_META } from "@/lib/loan-status";
import type { FormSpec } from "@/lib/export/form-document";
import type { SignatureBlockData } from "@/lib/export/pdf-signature";
import { ORG, ORG_NAME } from "@/lib/export/pdf-theme";
import { viewGate } from "@/components/layout/require-view";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default async function LoanPrintPage({ params }: { params: Promise<{ loanNo: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const { loanNo } = await params;

  const loan = await prisma.assetLoan.findUnique({
    where: { loanNo },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true, serialNo: true, category: { select: { nameTh: true } } } },
      department: { select: { name: true } },
      approvedBy: { select: { jobTitle: true, email: true } },
      handoverBy: { select: { jobTitle: true, email: true } },
      returnedBy: { select: { jobTitle: true, email: true } },
    },
  });
  if (!loan) notFound();

  // เลขที่เอกสาร = เลขประจำตัวของ record เอง เลขเดียวทั้งใบ — เดิมใช้ buildDocNo() สร้างเลขรันชุดที่สอง
  // จากวันเวลา (เช่น "LN-20260918-1119") มาแปะหัวกระดาษ/ท้ายกระดาษ ทั้งที่ในตารางก็พิมพ์เลขจริงอยู่แล้ว
  // คนถือกระดาษจึงเห็นเลขขึ้นต้นเหมือนกันสองชุดในใบเดียว (ดู CONTEXT.md "เลขที่เอกสาร" — แก้ 2569-09-18)
  const docNo = loan.loanNo;
  const trackUrl = SITE_URL && loan.trackToken ? `${SITE_URL}/track-loan/${loan.trackToken}` : null;
  const borrowerFullName = [loan.borrowerName, loan.borrowerSurname].filter(Boolean).join(" ");
  const assetLabel = loan.asset.deviceName ?? loan.asset.brand ?? loan.asset.category.nameTh;

  // 6 บทบาทแยกกันหมดตามข้อมูลจริง (ดู custody-labels.ts: by = ฝั่ง IT ที่ทำรายการ, to = พนักงานเบิก/คืน)
  // — เดิมเคยยุบเหลือ 3 ช่องแล้วผูกชื่อฝั่ง "by" (ไม่เคยเซ็นสด) เข้ากับรูปลายเซ็นของฝั่ง "to" ผิดคน
  const [
    borrowerSigUrl, handoverToSigUrl, returnedToSigUrl,
    approverSig, handoverBySig, returnedBySig,
  ] = await Promise.all([
    getSignedUrl(loan.signaturePath),
    getSignedUrl(loan.handoverSignaturePath),
    getSignedUrl(loan.returnedSignaturePath),
    buildApprovalSignature({
      role: "ผู้อนุมัติ", name: loan.approvedByName, jobTitle: loan.approvedBy?.jobTitle,
      email: loan.approvedBy?.email, approvedAt: loan.approvedAt, docNo, trackUrl,
    }),
    buildApprovalSignature({
      role: "ผู้ส่งมอบอุปกรณ์", name: loan.handoverByName, jobTitle: loan.handoverBy?.jobTitle,
      email: loan.handoverBy?.email, approvedAt: loan.handoverAt, dateOnly: true, docNo, trackUrl,
    }),
    buildApprovalSignature({
      role: "ผู้รับคืนอุปกรณ์", name: loan.returnedByName, jobTitle: loan.returnedBy?.jobTitle,
      email: loan.returnedBy?.email, approvedAt: loan.returnedAt, dateOnly: true, docNo, trackUrl,
    }),
  ]);

  const signatures: SignatureBlockData[] = [
    { role: "ผู้ขอยืม", nameValue: borrowerFullName, signatureImageUrl: borrowerSigUrl ?? undefined },
    approverSig,
    handoverBySig,
    { role: "ผู้รับอุปกรณ์", mode: "blank", nameValue: loan.handoverToName ?? undefined, signatureImageUrl: handoverToSigUrl ?? undefined },
    { role: "ผู้ส่งคืนอุปกรณ์", mode: "blank", nameValue: loan.returnedToName ?? undefined, signatureImageUrl: returnedToSigUrl ?? undefined },
    returnedBySig,
  ];

  const pdfSpec: FormSpec = {
    org: ORG_NAME,
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบยืม-คืนอุปกรณ์ IT",
    formCode: docNo,
    date: formatDate(loan.createdAt),
    logo: true,
    accent: "#7A4DBF",
    sections: [
      {
        type: "fields",
        heading: "รายละเอียดการยืม",
        fields: [
          { label: "อุปกรณ์", value: `${loan.asset.assetId} · ${assetLabel}` },
          { label: "Serial No.", value: loan.asset.serialNo ?? "-" },
          { label: "ผู้ยืม", value: borrowerFullName },
          { label: "แผนก", value: loan.department?.name ?? "-" },
          { label: "เบอร์ติดต่อ", value: loan.borrowerPhone ?? "-" },
          { label: "ช่วงที่ยืม", value: `${formatDate(loan.startDate)} – ${formatDate(loan.endDate)}` },
          { label: "สถานะปัจจุบัน", value: LOAN_STATUS_META[loan.status].label },
          { label: "วัตถุประสงค์", value: loan.purpose || "-" },
        ],
      },
    ],
    signatures,
    footer: `${docNo} · ${ORG} · พิมพ์จากระบบ SEMed Nexus · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`loan-${loan.loanNo}`}
      title="ใบยืม-คืนอุปกรณ์ IT"
      subtitle={loan.loanNo}
      backFallback={`/loans/${loan.loanNo}`}
    />
  );
}
