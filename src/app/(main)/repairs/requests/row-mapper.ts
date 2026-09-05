import type { RepairRequest, RepairStatus } from "@prisma/client";
import type { TicketConfig } from "@/lib/ticket-config";
import { type BusinessHoursConfig, DEFAULT_BUSINESS_HOURS, addBusinessHours } from "@/lib/business-hours";
import { OPENISH_STATUSES, type Row } from "./shared";

// นาฬิกา SLA เดินเฉพาะตอนที่งานยังอยู่ในมือ IT — ดู isOpenish ใน shared.ts ว่าทำไม converted ไม่นับ
const OPEN = new Set(OPENISH_STATUSES as readonly string[]);

export type RequestWithRelations = RepairRequest & {
  department: { name: string } | null;
  convertedTicket: { ticketNo: string; status: RepairStatus } | null;
  stream: { code: string; name: string; accent: string };
};

/**
 * แปลงแถว RepairRequest ดิบ → Row พร้อมคำนวณ SLA ทั้งคู่ (ตอบรับ + แก้ไขเสร็จ)
 * ใช้ร่วมกันทั้งหน้ารายการ, หน้ารายละเอียด, และ Dispatch Board — กันคำนวณ SLA เพี้ยนไม่ตรงกันระหว่างหน้า
 *
 * ⚠️ **นาฬิกา SLA เดินเฉพาะเวลาทำการ** (จ.-ส. 08:00-17:00 ตั้งค่าได้ที่ /settings/holidays)
 * เปลี่ยนจากการนับ 24 ชม. เดิมเมื่อ 2569-09-02 เพราะ SLA ด่วนสูง 4 ชม. ทำให้คำร้องที่แจ้ง 16:30
 * วันเสาร์ "เกิน SLA" ตอนตี 4 วันอาทิตย์ทั้งที่ไม่มีใครอยู่ทำงาน
 *
 * ค่านี้ต้องเป็นชุดเดียวกับที่ KPI ใช้เสมอ (`loadBusinessHours()` ฝั่ง server) — ถ้าแยกกันคำนวณ
 * ตัวเลขบนบอร์ดกับบนรายงาน KPI จะไม่ตรงกัน · ไม่ส่ง `businessHours` มา = ใช้ค่าเริ่มต้น (ไม่รวมวันหยุด)
 */
export function toRow(
  r: RequestWithRelations,
  cfg: Pick<TicketConfig, "slaHours" | "slaDefault" | "slaResponseHours">,
  now: number,
  signed: Record<string, string | null>,
  businessHours: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): Row {
  const resolveHours = cfg.slaHours[r.priority as keyof typeof cfg.slaHours] ?? cfg.slaDefault;
  const resolveDueMs = addBusinessHours(r.createdAt, resolveHours, businessHours).getTime();
  const responseHours = cfg.slaResponseHours[r.priority as keyof typeof cfg.slaResponseHours] ?? cfg.slaHours[r.priority as keyof typeof cfg.slaHours] ?? cfg.slaDefault;
  const responseDueMs = addBusinessHours(r.createdAt, responseHours, businessHours).getTime();
  const open = OPEN.has(r.status);

  return {
    id: r.id,
    requestNo: r.requestNo,
    trackToken: r.trackToken,
    reporterName: [r.reporterName, r.reporterSurname].filter(Boolean).join(" "),
    reporterPhone: r.reporterPhone,
    departmentId: r.departmentId,
    departmentName: r.department?.name ?? null,
    location: r.location,
    problemTypes: r.problemTypes,
    description: r.description,
    priority: r.priority,
    status: r.status,
    incidentDate: r.incidentDate ? r.incidentDate.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    dueDate: new Date(resolveDueMs).toISOString(),
    overdue: open && now > resolveDueMs,
    responseDueDate: new Date(responseDueMs).toISOString(),
    respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
    responseOverdue: open && !r.respondedAt && now > responseDueMs,
    assignedToEmail: r.assignedToEmail,
    resolutionNote: r.resolutionNote,
    extraData: (r.extraData as Record<string, { label: string; value: unknown }> | null) ?? null,
    attachments: (r.attachments ?? []).map((p) => signed[p] ?? null),
    convertedTicketId: r.convertedTicketId,
    convertedTicket: r.convertedTicket ? { ticketNo: r.convertedTicket.ticketNo, status: r.convertedTicket.status } : null,
    streamCode: r.stream.code,
    streamName: r.stream.name,
    streamAccent: r.stream.accent,
  };
}
