import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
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
      handedOverByEmployee: { select: { fullName: true } },
      handedOverDepartment: { select: { name: true } },
    },
  });
  if (!ticket || ticket.deletedAt) notFound();

  const docNo = buildDocNo("RP", ticket.createdAt);
  const trackUrl = SITE_URL && ticket.sourceRequest?.trackToken ? `${SITE_URL}/track/${ticket.sourceRequest.trackToken}` : null;
  // ใบใหม่ (หลัง migration ผู้ส่งซ่อม) มี handedOverBy* ตรงๆ อยู่แล้วไม่ว่าเปิดตรงหรือแปลงจากคำร้อง —
  // ใบเก่าก่อน migration fallback ไปที่ sourceRequest.reporterName เหมือนเดิม
  const reporterName = ticket.handedOverByEmployee?.fullName || ticket.handedOverByName
    || (ticket.sourceRequest ? [ticket.sourceRequest.reporterName, ticket.sourceRequest.reporterSurname].filter(Boolean).join(" ") : null);
  const handoverDeptName = ticket.handedOverDepartment?.name ?? ticket.sourceRequest?.department?.name ?? null;

  const [receivedSigUrl, intakeSigUrl, approverSig] = await Promise.all([
    getSignedUrl(ticket.signaturePath),
    getSignedUrl(ticket.intakeSignaturePath),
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
    accent: "#C2410C",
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
          { label: "แผนก", value: handoverDeptName ?? "-" },
          { label: "ร้าน/ศูนย์ซ่อม", value: ticket.vendor?.name ?? ticket.vendorName ?? "-" },
          { label: "วันที่ส่งซ่อม", value: ticket.sentDate ? formatDate(ticket.sentDate) : "-" },
          { label: "วันที่รับคืน", value: ticket.returnedDate ? formatDate(ticket.returnedDate) : "-" },
          // ตั๋วปิดแล้วพิมพ์ค่าจริง — ยังเปิดอยู่พิมพ์ค่าประมาณการแทน (คนละฟิลด์ ดู CONTEXT.md "Estimated Cost vs Actual Cost")
          ticket.status === "returned"
            ? { label: "ค่าใช้จ่ายจริง", value: ticket.cost != null ? formatCurrency(Number(ticket.cost)) : "-" }
            : { label: "ค่าประมาณการ", value: ticket.estimatedCost != null ? formatCurrency(Number(ticket.estimatedCost)) : "-" },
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
      { role: "ผู้แจ้งซ่อม", nameValue: reporterName ?? undefined, signatureImageUrl: intakeSigUrl ?? undefined },
      { role: "ช่างผู้ปฏิบัติงาน", nameValue: ticket.technicianName ?? undefined },
      approverSig,
      { role: "ผู้รับคืน", nameValue: ticket.receivedBy ?? undefined, signatureImageUrl: receivedSigUrl ?? undefined },
    ],
    footer: `${docNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`repair-${ticket.ticketNo}`}
      title="ใบงานซ่อม / เคลมอุปกรณ์ IT"
      subtitle={ticket.ticketNo}
      backFallback={`/repairs/${ticket.ticketNo}`}
    />
  );
}
