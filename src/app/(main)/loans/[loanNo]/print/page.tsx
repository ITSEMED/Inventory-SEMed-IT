import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "@/components/assets/print-button";
import { FormPdfButton } from "@/components/assets/form-pdf-button";
import { buildDocNo } from "@/lib/export/pdf-letterhead";
import { buildApprovalSignature } from "@/lib/document-signature";
import { getSignedUrl } from "@/lib/media";
import { formatDate, formatDateTime } from "@/lib/utils";
import { LOAN_STATUS_META } from "@/lib/loan-status";
import type { FormSpec } from "@/lib/export/form-document";
import type { SignatureBlockData } from "@/lib/export/pdf-signature";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default async function LoanPrintPage({ params }: { params: Promise<{ loanNo: string }> }) {
  const { loanNo } = await params;

  const loan = await prisma.assetLoan.findUnique({
    where: { loanNo },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true, serialNo: true, category: { select: { nameTh: true } } } },
      department: { select: { name: true } },
      approvedBy: { select: { jobTitle: true, email: true } },
    },
  });
  if (!loan) notFound();

  const docNo = buildDocNo("LN", loan.createdAt);
  const trackUrl = SITE_URL && loan.trackToken ? `${SITE_URL}/track-loan/${loan.trackToken}` : null;
  const borrowerFullName = [loan.borrowerName, loan.borrowerSurname].filter(Boolean).join(" ");
  const assetLabel = loan.asset.deviceName ?? loan.asset.brand ?? loan.asset.category.nameTh;

  const [borrowerSigUrl, approverSig] = await Promise.all([
    getSignedUrl(loan.signaturePath),
    buildApprovalSignature({
      role: "ผู้อนุมัติ",
      name: loan.approvedByName,
      jobTitle: loan.approvedBy?.jobTitle,
      email: loan.approvedBy?.email,
      approvedAt: loan.approvedAt,
      docNo,
      trackUrl,
    }),
  ]);

  // "ผู้ส่งมอบ/ผู้รับคืน" — ลายเซ็นสดต่อรายการ (คนละอย่างกับลายเซ็นประจำตัวผู้อนุมัติด้านบน)
  // ใช้ขั้นล่าสุดที่เกิดขึ้นจริง: คืนแล้ว > ส่งมอบแล้ว > ยังไม่ถึงขั้นนั้น (บล็อกว่าง)
  const custodySig: SignatureBlockData = loan.returnedAt
    ? { role: "ผู้รับคืน", mode: "blank", nameValue: loan.returnedByName ?? undefined, signatureImageUrl: (await getSignedUrl(loan.returnedSignaturePath)) ?? undefined }
    : loan.handoverAt
      ? { role: "ผู้ส่งมอบ", mode: "blank", nameValue: loan.handoverByName ?? undefined, signatureImageUrl: (await getSignedUrl(loan.handoverSignaturePath)) ?? undefined }
      : { role: "ผู้ส่งมอบ/ผู้รับคืน", mode: "blank" };

  const pdfSpec: FormSpec = {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบยืม-คืนอุปกรณ์ IT",
    formCode: docNo,
    date: formatDate(loan.createdAt),
    logo: true,
    sections: [
      {
        type: "fields",
        heading: "รายละเอียดการยืม",
        fields: [
          { label: "เลขที่ใบยืม", value: loan.loanNo },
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
    signatures: [
      { role: "ผู้ยืม", nameValue: borrowerFullName, signatureImageUrl: borrowerSigUrl ?? undefined },
      approverSig,
      custodySig,
    ],
    footer: `${docNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <PrintButton hidePrint>
        <FormPdfButton spec={pdfSpec} filename={`loan-${loan.loanNo}`} />
      </PrintButton>
      <div className="border-b bg-gray-50 px-4 py-2 text-xs text-gray-500 print:hidden">
        ใบยืม-คืนอุปกรณ์ IT · {loan.loanNo}
      </div>
      <div className="mx-auto max-w-[210mm] p-8 text-sm text-gray-500 print:p-0">
        กดปุ่ม &ldquo;พิมพ์&rdquo; หรือ &ldquo;ดาวน์โหลด PDF&rdquo; ด้านบนเพื่อดูเอกสาร
      </div>
    </div>
  );
}
