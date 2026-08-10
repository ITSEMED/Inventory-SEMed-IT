import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PrintButton } from "@/components/assets/print-button";
import { FormPdfButton } from "@/components/assets/form-pdf-button";
import { buildDocNo } from "@/lib/export/pdf-letterhead";
import { formatDate, formatDateTime } from "@/lib/utils";
import { PRIORITY_META, STATUS_META } from "../../shared";
import type { FormSpec, FormField } from "@/lib/export/form-document";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

// ป้ายประเภทปัญหา — ก็อปจาก track/[token]/status-tracker.tsx (ไม่มีแหล่งกลางในระบบตอนนี้)
const PROBLEM_TYPE_LABELS: Record<string, string> = {
  hardware: "Hardware", software: "Software", network: "Network", other: "อื่นๆ",
};

type ExtraEntry = { label: string; value: unknown };

export default async function RequestReceiptPrintPage({ params }: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await params;
  const id = Number(requestId);
  if (!Number.isFinite(id)) notFound();

  const request = await prisma.repairRequest.findUnique({
    where: { id },
    include: { department: { select: { name: true } } },
  });
  if (!request || request.deletedAt) notFound();

  const docNo = buildDocNo("REQ", request.createdAt);
  const trackUrl = SITE_URL && request.trackToken ? `${SITE_URL}/track/${request.trackToken}` : null;
  const reporterName = [request.reporterName, request.reporterSurname].filter(Boolean).join(" ");
  const extras = request.extraData && typeof request.extraData === "object"
    ? Object.entries(request.extraData as Record<string, ExtraEntry>)
    : [];

  // QR ต้องสร้างฝั่ง Node ตรงนี้ (react-pdf รันฝั่ง client ตอนกดพิมพ์ แต่ QRCode.toDataURL ใช้ได้ทั้งคู่ —
  // สร้างที่นี่ตอน render หน้าเลยง่ายกว่า ไม่ต้องส่ง trackUrl ไปสร้างซ้ำฝั่ง client)
  const qrDataUrl = trackUrl ? await (await import("qrcode")).default.toDataURL(trackUrl, { width: 160, margin: 1, errorCorrectionLevel: "M" }) : undefined;

  const detailFields: FormField[] = [
    { label: "เลขที่คำร้อง", value: request.requestNo },
    { label: "วันที่แจ้ง", value: formatDateTime(request.createdAt) },
    { label: "ผู้แจ้ง", value: reporterName },
    { label: "เบอร์ติดต่อ", value: request.reporterPhone ?? "-" },
    { label: "แผนก", value: request.department?.name ?? "-" },
    { label: "สถานที่เกิดเหตุ", value: request.location },
    { label: "วันที่เกิดปัญหา", value: request.incidentDate ? formatDate(request.incidentDate) : "-" },
    { label: "ประเภทปัญหา", value: request.problemTypes.map((t) => PROBLEM_TYPE_LABELS[t] ?? t).join(", ") || "-" },
    { label: "ความเร่งด่วน", value: PRIORITY_META[request.priority]?.label ?? request.priority },
    { label: "สถานะปัจจุบัน", value: STATUS_META[request.status]?.label ?? request.status },
    { label: "รูปแนบ", value: request.attachments.length ? `${request.attachments.length} รูป (ดูในระบบ)` : "ไม่มี" },
  ];
  const extraFields: FormField[] = extras.map(([, v]) => ({
    label: v.label,
    value: Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-"),
  }));

  const pdfSpec: FormSpec = {
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: "ใบรับแจ้งปัญหา IT",
    formCode: docNo,
    date: formatDate(request.createdAt),
    logo: true,
    sections: [
      { type: "fields", heading: "รายละเอียดคำร้อง", fields: detailFields },
      ...(extraFields.length ? [{ type: "fields" as const, heading: "ข้อมูลเพิ่มเติม", fields: extraFields }] : []),
      { type: "box", label: "รายละเอียดปัญหาที่แจ้ง", height: 70 },
    ],
    signatures: [
      { role: "ผู้แจ้ง", nameValue: reporterName },
      { role: "ผู้รับแจ้ง (IT)", nameValue: request.assignedToEmail ?? undefined, qrDataUrl, docNo, mode: qrDataUrl ? "receipt" : undefined,
        signedAt: formatDateTime(request.createdAt) },
    ],
    footer: `${docNo} · โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ฝ่าย IT · เอกสารนี้ยืนยันว่ามีการแจ้งปัญหาเข้าระบบจริง · พิมพ์เมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <div className="min-h-screen bg-white text-black">
      <PrintButton hidePrint>
        <FormPdfButton spec={pdfSpec} filename={`request-${request.requestNo}`} />
      </PrintButton>
      <div className="border-b bg-gray-50 px-4 py-2 text-xs text-gray-500 print:hidden">
        ใบรับแจ้งปัญหา IT · {request.requestNo}
      </div>
      <div className="mx-auto max-w-[210mm] p-8 text-sm text-gray-500 print:p-0">
        กดปุ่ม &ldquo;พิมพ์&rdquo; หรือ &ldquo;ดาวน์โหลด PDF&rdquo; ด้านบนเพื่อดูเอกสาร
      </div>
    </div>
  );
}
