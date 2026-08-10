import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "@/components/assets/print-button";
import { FormPdfButton } from "@/components/assets/form-pdf-button";
import { buildDocNo } from "@/lib/export/pdf-letterhead";
import { buildApprovalSignature } from "@/lib/document-signature";
import { resolveApproverDisplay } from "@/lib/resolve-approver";
import { formatDate, formatDateTime } from "@/lib/utils";
import { PROC_ITEM_TH, type ItemStatus } from "@/lib/procurement";
import type { FormSpec } from "@/lib/export/form-document";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default async function ProcurementPrintPage({ params }: { params: Promise<{ requestNo: string }> }) {
  const { requestNo } = await params;

  const request = await prisma.procurementRequest.findUnique({
    where: { requestNo },
    include: {
      department: { select: { name: true } },
      items: { orderBy: { lineNo: "asc" } },
    },
  });
  if (!request || request.deletedAt) notFound();

  const docNo = buildDocNo("PR", request.createdAt);
  const trackUrl = SITE_URL && request.trackToken ? `${SITE_URL}/track-request/${request.trackToken}` : null;

  // "ตรวจของชำรุด" (verified) คือขั้นที่มีคนจริงกดยืนยันในระบบปัจจุบัน (4 ขั้น: รอดำเนินการ→
  // ตรวจของชำรุด→รอสั่งของ→จ่ายแล้ว) — ระบบไม่มีขั้น "อนุมัติ" แยกอีกต่อไป (ดู procurement.ts
  // คอมเมนต์: approved เป็นสถานะเก่าที่ไม่มีโค้ดไหนเขียนแล้ว) จึงใช้ผู้ตรวจเป็นผู้ลงนามฝั่ง IT
  const verifier = await resolveApproverDisplay(request.verifiedByEmail);
  const approverSig = await buildApprovalSignature({
    role: "ผู้ตรวจสอบ / อนุมัติ (IT)",
    name: verifier.name,
    jobTitle: verifier.jobTitle,
    email: request.verifiedByEmail,
    approvedAt: request.verifiedAt,
    docNo,
    trackUrl,
  });

  const itemFields = request.items.map((it, i) => ({
    label: `รายการที่ ${i + 1}`,
    value: `${it.itemDescription} × ${it.quantity} (${PROC_ITEM_TH[it.status as ItemStatus] ?? it.status})`,
  }));

  const pdfSpec: FormSpec = {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบเบิกอุปกรณ์ IT",
    formCode: docNo,
    date: formatDate(request.createdAt),
    logo: true,
    sections: [
      {
        type: "fields",
        heading: "รายละเอียดคำขอ",
        fields: [
          { label: "เลขที่คำขอ", value: request.requestNo },
          { label: "ผู้ขอเบิก", value: request.reporterName },
          { label: "แผนก", value: request.department?.name ?? "-" },
          { label: "เบอร์ติดต่อ", value: request.reporterPhone ?? "-" },
          { label: "ต้องการภายใน", value: request.neededByDate ? formatDate(request.neededByDate) : "-" },
          { label: "เหตุผล/ความจำเป็น", value: request.reason ?? "-" },
        ],
      },
      { type: "fields", heading: `รายการที่ขอ (${request.items.length})`, fields: itemFields.length ? itemFields : [{ label: "รายการ", value: "-" }] },
    ],
    signatures: [
      { role: "ผู้ขอเบิก", nameValue: request.reporterName, lines: [{ label: "แผนก", value: request.department?.name ?? undefined }] },
      approverSig,
      { role: "ผู้รับของ" },
    ],
    footer: `${docNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <PrintButton hidePrint>
        <FormPdfButton spec={pdfSpec} filename={`procurement-${request.requestNo}`} />
      </PrintButton>
      <div className="border-b bg-gray-50 px-4 py-2 text-xs text-gray-500 print:hidden">
        ใบเบิกอุปกรณ์ IT · {request.requestNo}
      </div>
      <div className="mx-auto max-w-[210mm] p-8 text-sm text-gray-500 print:p-0">
        กดปุ่ม &ldquo;พิมพ์&rdquo; หรือ &ldquo;ดาวน์โหลด PDF&rdquo; ด้านบนเพื่อดูเอกสาร
      </div>
    </div>
  );
}
