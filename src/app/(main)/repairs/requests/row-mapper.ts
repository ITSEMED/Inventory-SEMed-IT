import type { RepairRequest, RepairStatus } from "@prisma/client";
import type { TicketConfig } from "@/lib/ticket-config";
import { OPENISH_STATUSES, type Row } from "./shared";

// นาฬิกา SLA เดินเฉพาะตอนที่งานยังอยู่ในมือ IT — ดู isOpenish ใน shared.ts ว่าทำไม converted ไม่นับ
const OPEN = new Set(OPENISH_STATUSES as readonly string[]);

export type RequestWithRelations = RepairRequest & {
  department: { name: string } | null;
  convertedTicket: { ticketNo: string; status: RepairStatus } | null;
};

/**
 * แปลงแถว RepairRequest ดิบ → Row พร้อมคำนวณ SLA ทั้งคู่ (ตอบรับ + แก้ไขเสร็จ)
 * ใช้ร่วมกันทั้งหน้ารายการ, หน้ารายละเอียด, และ Dispatch Board — กันคำนวณ SLA เพี้ยนไม่ตรงกันระหว่างหน้า
 */
export function toRow(
  r: RequestWithRelations,
  cfg: Pick<TicketConfig, "slaHours" | "slaDefault" | "slaResponseHours">,
  now: number,
  signed: Record<string, string | null>
): Row {
  const resolveDueMs = r.createdAt.getTime() + (cfg.slaHours[r.priority as keyof typeof cfg.slaHours] ?? cfg.slaDefault) * 3600_000;
  const responseHours = cfg.slaResponseHours[r.priority as keyof typeof cfg.slaResponseHours] ?? cfg.slaHours[r.priority as keyof typeof cfg.slaHours] ?? cfg.slaDefault;
  const responseDueMs = r.createdAt.getTime() + responseHours * 3600_000;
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
  };
}
