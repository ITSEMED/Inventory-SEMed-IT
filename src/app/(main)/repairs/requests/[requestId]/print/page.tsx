import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { DocumentPreview } from "@/components/assets/document-preview";
import { formatDate, formatDateTime } from "@/lib/utils";
import { PRIORITY_META, STATUS_META } from "../../shared";
import { isProgrammerStream } from "@/lib/programmer-workflow";
import { getTicketConfig } from "@/lib/ticket-config";
import type { FormSpec, FormField } from "@/lib/export/form-document";
import { ORG_NAME } from "@/lib/export/pdf-theme";
import { viewGate } from "@/components/layout/require-view";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

// ป้ายประเภทปัญหา — ก็อปจาก track/[token]/status-tracker.tsx (ไม่มีแหล่งกลางในระบบตอนนี้)
const PROBLEM_TYPE_LABELS: Record<string, string> = {
  hardware: "Hardware", software: "Software", network: "Network", other: "อื่นๆ",
};

type ExtraEntry = { label: string; value: unknown };

export default async function RequestReceiptPrintPage({ params }: { params: Promise<{ requestId: string }> }) {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const { requestId } = await params;
  const id = Number(requestId);
  if (!Number.isFinite(id)) notFound();

  const request = await prisma.repairRequest.findUnique({
    where: { id },
    include: { department: { select: { name: true } }, stream: { select: { code: true, name: true } } },
  });
  if (!request || request.deletedAt) notFound();

  // เลขที่เอกสาร = เลขประจำตัวของ record เอง เลขเดียวทั้งใบ — เดิมใช้ buildDocNo() สร้างเลขรันชุดที่สอง
  // จากวันเวลา (เช่น "REQ-20260918-1119") มาแปะหัวกระดาษ/ท้ายกระดาษ ทั้งที่ในตารางก็พิมพ์เลขจริงอยู่แล้ว
  // คนถือกระดาษจึงเห็นเลขขึ้นต้นเหมือนกันสองชุดในใบเดียว (ดู CONTEXT.md "เลขที่เอกสาร" — แก้ 2569-09-18)
  const docNo = request.requestNo;
  const { priorityLabels } = await getTicketConfig();
  // หัวกระดาษต้องบอกว่าเป็นใบของระบบไหน — เดิม hardcode "ใบรับแจ้งปัญหา IT" ทุก stream ทำให้ใบของ
  // HIS/CRM พิมพ์ออกมาแล้วอ้างฝ่ายผิด (ผู้แจ้งเอาไปยื่นให้โปรแกรมเมอร์ แต่กระดาษเขียนว่าฝ่าย IT)
  const programmerStream = isProgrammerStream(request.stream.code);
  const docTitle = programmerStream ? `ใบรับแจ้งปัญหา${request.stream.name.replace(/^แจ้งปัญหา/, "")}` : "ใบรับแจ้งปัญหา IT";
  const receiverRole = programmerStream ? "ผู้รับแจ้ง (ผู้ดูแลระบบ)" : "ผู้รับแจ้ง (IT)";
  const ownerLine = programmerStream ? request.stream.name : "ฝ่าย IT";
  const trackUrl = SITE_URL && request.trackToken ? `${SITE_URL}/track/${request.trackToken}` : null;
  const reporterName = [request.reporterName, request.reporterSurname].filter(Boolean).join(" ");
  const extras = request.extraData && typeof request.extraData === "object"
    ? Object.entries(request.extraData as Record<string, ExtraEntry>)
    : [];

  // QR ต้องสร้างฝั่ง Node ตรงนี้ (react-pdf รันฝั่ง client ตอนกดพิมพ์ แต่ QRCode.toDataURL ใช้ได้ทั้งคู่ —
  // สร้างที่นี่ตอน render หน้าเลยง่ายกว่า ไม่ต้องส่ง trackUrl ไปสร้างซ้ำฝั่ง client)
  const qrDataUrl = trackUrl ? await (await import("qrcode")).default.toDataURL(trackUrl, { width: 160, margin: 1, errorCorrectionLevel: "M" }) : undefined;

  const detailFields: FormField[] = [
    { label: "วันที่แจ้ง", value: formatDateTime(request.createdAt) },
    { label: "ผู้แจ้ง", value: reporterName },
    // ฟอร์มสาธารณะเลิกถามเบอร์แล้ว (2569-09-28) — พิมพ์แถวนี้เฉพาะใบเก่าที่มีเบอร์จริง ไม่พิมพ์ช่องว่าง
    ...(request.reporterPhone ? [{ label: "เบอร์ติดต่อ", value: request.reporterPhone }] : []),
    { label: "แผนก", value: request.department?.name ?? "-" },
    // HIS/CRM ไม่เก็บสถานที่/ประเภทปัญหาตั้งแต่ในฟอร์มแล้ว (TicketField.streamCode) — ไม่ต้องพิมพ์ช่องว่าง
    ...(programmerStream ? [] : [
      { label: "สถานที่เกิดเหตุ", value: request.location },
    ]),
    { label: "วันที่เกิดปัญหา", value: request.incidentDate ? formatDate(request.incidentDate) : "-" },
    ...(programmerStream ? [] : [
      { label: "ประเภทปัญหา", value: request.problemTypes.map((t) => PROBLEM_TYPE_LABELS[t] ?? t).join(", ") || "-" },
    ]),
    // priority คือความสำคัญที่คำนวณจาก ผลกระทบ × โอกาสลาม (ADR 0018) ใช้ป้ายที่แอดมินตั้งไว้ เหมือนหน้ารายละเอียดคำร้อง
    { label: "ความสำคัญ", value: priorityLabels[request.priority as keyof typeof priorityLabels] ?? PRIORITY_META[request.priority]?.short ?? request.priority },
    { label: "สถานะปัจจุบัน", value: STATUS_META[request.status]?.label ?? request.status },
    { label: "รูปแนบ", value: request.attachments.length ? `${request.attachments.length} รูป (ดูในระบบ)` : "ไม่มี" },
  ];
  const extraFields: FormField[] = extras.map(([, v]) => ({
    label: v.label,
    value: Array.isArray(v.value) ? v.value.join(", ") : String(v.value ?? "-"),
  }));

  const pdfSpec: FormSpec = {
    org: ORG_NAME,
    subOrg: "ฝ่ายเทคโนโลยีสารสนเทศ",
    title: docTitle,
    formCode: docNo,
    date: formatDate(request.createdAt),
    logo: true,
    // เดิม #B91C1C (แดง) ต่างจากเอกสารพี่น้อง 3 ใบที่เหลือซึ่งใช้เขียวองค์กรเดียวกันหมด (ใบยืม-คืน
    // #7A4DBF / ใบเบิก #1E8A4C / ใบซ่อม #C2410C — แดงเป็นสีที่ระบบใช้สื่อ "อันตราย/ผิดพลาด" ทุกจุดอื่น
    // ทำให้ใบนี้ดูเป็นเอกสารคนละชุดทั้งที่โครงสร้าง FormSpec เหมือนกันทุกประการ — เปลี่ยนให้ตรงชุดสี
    // องค์กร (เขียว ใบเดียวกับใบเบิกอุปกรณ์) ตามที่ผู้ใช้ยืนยัน (2569-09-02)
    accent: "#1E8A4C",
    sections: [
      { type: "fields", heading: "รายละเอียดคำร้อง", fields: detailFields },
      ...(extraFields.length ? [{ type: "fields" as const, heading: "ข้อมูลเพิ่มเติม", fields: extraFields }] : []),
      { type: "text", heading: "รายละเอียดปัญหาที่แจ้ง", value: request.description, minHeight: 70 },
    ],
    signatures: [
      { role: "ผู้แจ้ง", nameValue: reporterName },
      { role: receiverRole, nameValue: request.assignedToEmail ?? undefined, qrDataUrl, docNo, mode: qrDataUrl ? "receipt" : undefined,
        signedAt: formatDateTime(request.createdAt) },
    ],
    footer: `${docNo} · ${ORG_NAME} · ${ownerLine} · เอกสารนี้ยืนยันว่ามีการแจ้งปัญหาเข้าระบบจริง · พิมพ์เมื่อ ${formatDateTime(new Date())}`,
  };

  return (
    <DocumentPreview
      spec={pdfSpec}
      filename={`request-${request.requestNo}`}
      title={docTitle}
      subtitle={request.requestNo}
      backFallback={`/repairs/requests/${request.id}`}
    />
  );
}
