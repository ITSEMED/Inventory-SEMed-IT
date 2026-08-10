import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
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

  // สีป้ายสถานะรายการสำหรับ PDF — แปลงมาจาก ITEM_STATUS_CLASS (Tailwind, ใช้บนจอ) เป็น hex ตรง ๆ
  // เก็บไว้ในไฟล์นี้ที่เดียวก่อน (ยังไม่มีฟอร์มอื่นต้องใช้ป้ายสถานะแบบนี้) ค่อยย้ายไปรวมศูนย์ถ้ามีจุดที่ 2
  const ITEM_STATUS_BADGE: Record<ItemStatus, { bg: string; fg: string; border: string }> = {
    pending: { bg: "#e0f2fe", fg: "#0369a1", border: "#bae6fd" },
    awaiting_stock: { bg: "#fef3c7", fg: "#92400e", border: "#fde68a" },
    issued: { bg: "#d1fae5", fg: "#047857", border: "#a7f3d0" },
    cancelled: { bg: "#f3f4f6", fg: "#6b7280", border: "#e5e7eb" },
  };

  const itemRows = request.items.map((it, i) => {
    const status = (it.status as ItemStatus) ?? "pending";
    return {
      no: String(i + 1),
      item: it.itemDescription,
      qty: String(it.quantity),
      issuedQty: String(it.issuedQty ?? 0),
      status: { badge: { label: PROC_ITEM_TH[status] ?? status, ...ITEM_STATUS_BADGE[status] } },
    };
  });

  const pdfSpec: FormSpec = {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบเบิกอุปกรณ์ IT",
    formCode: docNo,
    date: formatDate(request.createdAt),
    logo: true,
    accent: "#1E8A4C",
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
      {
        type: "table",
        heading: `รายการที่ขอเบิก (${request.items.length})`,
        columns: [
          { key: "no", label: "ลำดับ", width: 34, align: "center" },
          { key: "item", label: "รายการอุปกรณ์" },
          { key: "qty", label: "จำนวน", width: 48, align: "center" },
          { key: "issuedQty", label: "ออกแล้ว", width: 48, align: "center" },
          { key: "status", label: "สถานะ", width: 84, align: "center" },
        ],
        rows: itemRows.length ? itemRows : [{ no: "-", item: "-", qty: "-", issuedQty: "-", status: "-" }],
      },
    ],
    signatures: [
      { role: "ผู้ขอเบิก", nameValue: request.reporterName, lines: [{ label: "แผนก", value: request.department?.name ?? undefined }] },
      approverSig,
      { role: "ผู้รับของ" },
    ],
    footer: `${docNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · พิมพ์จากระบบ SEMed IT Inventory · ออกเมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`procurement-${request.requestNo}`}
      title="ใบเบิกอุปกรณ์ IT"
      subtitle={request.requestNo}
      backFallback={`/procurement/${request.requestNo}`}
    />
  );
}
