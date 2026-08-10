import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "@/components/assets/print-button";
import { FormPdfButton } from "@/components/assets/form-pdf-button";
import { buildDocNo } from "@/lib/export/pdf-letterhead";
import { buildApprovalSignature } from "@/lib/document-signature";
import { getSignedUrl } from "@/lib/media";
import { formatDate, formatDateTime, formatCurrency } from "@/lib/utils";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";
import type { FormSpec } from "@/lib/export/form-document";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export default async function RepairPrintPage({ params }: { params: Promise<{ ticketNo: string }> }) {
  const { ticketNo } = await params;

  const ticket = await prisma.repairTicket.findUnique({
    where: { ticketNo },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true, serialNo: true, category: { select: { nameTh: true } } } },
      vendor: { select: { name: true } },
      approver: { select: { jobTitle: true, email: true, fullName: true } },
      sourceRequest: { select: { trackToken: true, reporterName: true, reporterSurname: true, department: { select: { name: true } } } },
    },
  });
  if (!ticket || ticket.deletedAt) notFound();

  const docNo = buildDocNo("RP", ticket.createdAt);
  const trackUrl = SITE_URL && ticket.sourceRequest?.trackToken ? `${SITE_URL}/track/${ticket.sourceRequest.trackToken}` : null;
  const reporterName = ticket.sourceRequest
    ? [ticket.sourceRequest.reporterName, ticket.sourceRequest.reporterSurname].filter(Boolean).join(" ")
    : null;

  const [receivedSigUrl, approverSig] = await Promise.all([
    getSignedUrl(ticket.signaturePath),
    buildApprovalSignature({
      role: "ผู้อนุมัติค่าซ่อม (เกินวงเงิน)",
      name: ticket.approver?.fullName,
      jobTitle: ticket.approver?.jobTitle,
      email: ticket.approver?.email,
      approvedAt: ticket.approvedAt,
      docNo,
      trackUrl,
    }),
  ]);

  const pdfSpec: FormSpec = {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบงานซ่อม / เคลมอุปกรณ์ IT",
    formCode: docNo,
    date: formatDate(ticket.createdAt),
    logo: true,
    sections: [
      {
        type: "fields",
        heading: "รายละเอียดงานซ่อม",
        fields: [
          { label: "เลขที่ใบซ่อม", value: ticket.ticketNo },
          { label: "อุปกรณ์", value: `${ticket.asset.assetId} · ${ticket.asset.deviceName ?? ticket.asset.brand ?? ticket.asset.category.nameTh}` },
          { label: "Serial No.", value: ticket.asset.serialNo ?? "-" },
          { label: "ประเภทงาน", value: REPAIR_TYPE_LABEL[ticket.type] },
          { label: "ผู้แจ้ง", value: reporterName || ticket.createdByEmail || "-" },
          { label: "แผนก", value: ticket.sourceRequest?.department?.name ?? "-" },
          { label: "ร้าน/ศูนย์ซ่อม", value: ticket.vendor?.name ?? ticket.vendorName ?? "-" },
          { label: "วันที่ส่งซ่อม", value: ticket.sentDate ? formatDate(ticket.sentDate) : "-" },
          { label: "วันที่รับคืน", value: ticket.returnedDate ? formatDate(ticket.returnedDate) : "-" },
          { label: "ค่าใช้จ่าย", value: ticket.cost != null ? formatCurrency(Number(ticket.cost)) : "-" },
        ],
      },
      {
        type: "fields",
        heading: "อาการ / ผลการซ่อม",
        fields: [
          { label: "อาการที่แจ้ง", value: ticket.symptom ?? "-" },
          { label: "ผลการซ่อม", value: ticket.resolution ?? "-" },
        ],
      },
    ],
    signatures: [
      { role: "ผู้แจ้งซ่อม", nameValue: reporterName ?? undefined },
      { role: "ช่างผู้ปฏิบัติงาน", nameValue: ticket.technicianName ?? undefined },
      approverSig,
      { role: "ผู้รับคืน", nameValue: ticket.receivedBy ?? undefined, signatureImageUrl: receivedSigUrl ?? undefined },
    ],
    footer: `${docNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <PrintButton hidePrint>
        <FormPdfButton spec={pdfSpec} filename={`repair-${ticket.ticketNo}`} />
      </PrintButton>
      <div className="border-b bg-gray-50 px-4 py-2 text-xs text-gray-500 print:hidden">
        ใบงานซ่อม/เคลมอุปกรณ์ IT · {ticket.ticketNo}
      </div>
      <div className="mx-auto max-w-[210mm] p-8 text-sm text-gray-500 print:p-0">
        กดปุ่ม &ldquo;พิมพ์&rdquo; หรือ &ldquo;ดาวน์โหลด PDF&rdquo; ด้านบนเพื่อดูเอกสาร
      </div>
    </div>
  );
}
