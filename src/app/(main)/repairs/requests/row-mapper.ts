import type { RepairRequest, RepairStatus } from "@prisma/client";
import type { TicketConfig } from "@/lib/ticket-config";
import { type BusinessHoursConfig, DEFAULT_BUSINESS_HOURS, addBusinessMinutes, withStreamLeave } from "@/lib/business-hours";
import { mergeStreamSla, slaMinutesFor } from "@/lib/stream-sla";
import { computeRequestPausedMinutes } from "@/lib/work-pause";
import { resolveDueDate, respondDueDate } from "@/lib/request-priority";
import { computeEffectiveDueDate } from "@/lib/design/pause";
import { isProgrammerStream } from "@/lib/programmer-workflow";
import { OPENISH_STATUSES, type Row } from "./shared";

// นาฬิกา SLA เดินเฉพาะตอนที่งานยังอยู่ในมือ IT — ดู isOpenish ใน shared.ts ว่าทำไม converted ไม่นับ
const OPEN = new Set(OPENISH_STATUSES as readonly string[]);

export type RequestWithRelations = RepairRequest & {
  department: { name: string } | null;
  convertedTicket: { ticketNo: string; status: RepairStatus } | null;
  /**
   * SLA ต่อ stream ต้อง select มาด้วยทุกจุดที่เรียก toRow() — เป็นค่าที่ตัดสิน "เกินกำหนด" บนกระดาน
   * ให้ตรงกับที่รายงาน KPI ใช้ (ดูคอมเมนต์ในตัวฟังก์ชัน)
   */
  stream: {
    code: string; name: string; accent: string;
    slaResolveMinutes: unknown; slaRespondMinutes: unknown; slaDefaultMinutes: number | null;
  };
  /**
   * คอมเมนต์ของคำร้อง — ใช้หา "ผู้แจ้งตอบกลับล่าสุด" (แถวที่ `authorEmail` เป็น null คือข้อความที่ผู้แจ้ง
   * พิมพ์เองจากหน้าติดตาม) กระดานส่งมาแค่แถวเดียวที่กรอง+เรียงมาแล้ว (take: 1) ส่วนหน้ารายละเอียดส่ง
   * ทั้งเธรดมา — ที่นี่จึงกรอง `authorEmail == null` เองเสมอ ไม่เชื่อว่าผู้เรียกกรองมาให้แล้ว
   */
  comments?: { createdAt: Date; authorEmail: string | null }[];
  /**
   * ช่วงที่นาฬิกา SLA หยุดเดิน (สถานะ "รออะไหล่") — ต้อง select มาด้วยทุกจุดที่เรียก toRow()
   * ไม่ส่งมา = ถือว่าไม่เคยหยุดเลย เส้นตายจะสั้นกว่าความจริงและธง "เกินกำหนด" จะไม่ตรงกับรายงาน KPI
   */
  pauses?: { startedAt: Date; endedAt: Date | null }[];
};

/**
 * แปลงแถว RepairRequest ดิบ → Row พร้อมคำนวณ SLA ทั้งคู่ (ตอบรับ + แก้ไขเสร็จ)
 * ใช้ร่วมกันทั้งหน้ารายการ, หน้ารายละเอียด, และ Dispatch Board — กันคำนวณ SLA เพี้ยนไม่ตรงกันระหว่างหน้า
 *
 * ⚠️ **นาฬิกา SLA เดินเฉพาะเวลาทำการ** (จ.-ส. 08:00-17:00 ตั้งค่าได้ที่ /settings/service-desk)
 * เปลี่ยนจากการนับ 24 ชม. เดิมเมื่อ 2569-09-02 เพราะ SLA ด่วนสูง 4 ชม. ทำให้คำร้องที่แจ้ง 16:30
 * วันเสาร์ "เกิน SLA" ตอนตี 4 วันอาทิตย์ทั้งที่ไม่มีใครอยู่ทำงาน
 *
 * ค่านี้ต้องเป็นชุดเดียวกับที่ KPI ใช้เสมอ (`loadBusinessHours()` ฝั่ง server) — ถ้าแยกกันคำนวณ
 * ตัวเลขบนบอร์ดกับบนรายงาน KPI จะไม่ตรงกัน · ไม่ส่ง `businessHours` มา = ใช้ค่าเริ่มต้น (ไม่รวมวันหยุด)
 *
 * ⚠️ **เส้นตายมาจาก `mergeStreamSla()` เท่านั้น** (ค่าตั้งทับต่อ stream หน่วยนาที ทับค่ากลางหน่วยชั่วโมง
 * จาก /settings/service-desk) — ตัวเดียวกับที่ `kpi/compute.ts` ใช้ตัดสิน M2/P1 · เดิมที่นี่อ่านค่ากลาง
 * อย่างเดียว พอมีใครตั้ง SLA ตอบรับของ HIS/CRM เป็นนาที ธง "เกินกำหนด" บนกระดานกับตัวเลขในรายงาน KPI
 * จะแยกจากกันเงียบ ๆ ทันที (แก้ 2569-09-06) — ห้ามกลับไปคำนวณจาก cfg ตรง ๆ อีก
 */
export function toRow(
  r: RequestWithRelations,
  cfg: Pick<TicketConfig, "slaResolveMinutes" | "slaDefaultMinutes" | "slaRespondMinutes">,
  now: number,
  signed: Record<string, string | null>,
  globalBusinessHours: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): Row {
  // วันลาของผู้ให้บริการมีผลเฉพาะช่องของคำร้องนี้ — ต้องเป็นตัวเดียวกับที่ kpi/compute.ts ใช้
  const businessHours = withStreamLeave(globalBusinessHours, r.stream.code);
  const sla = mergeStreamSla(r.stream, cfg);
  // เวลาที่นาฬิกาหยุดเดิน (รออะไหล่) — เลื่อนเส้นตาย "แก้ไขเสร็จ" ออกไปเท่าที่หยุดจริง
  // ต้องเป็นสูตรเดียวกับที่ KPI M2 ใช้เสมอ (computePausedBusinessMinutes + addBusinessMinutes)
  // ไม่เลื่อนเส้นตาย "ตอบรับ" เพราะการรับเรื่องเกิดก่อนจะรู้ว่าต้องสั่งของอยู่แล้ว
  const pausedMinutes = computeRequestPausedMinutes(r.pauses ?? [], {
    hardStop: r.closedAt ?? new Date(now),
    cfg: businessHours,
  });
  // เส้นตายทั้งสองเส้นมาจาก request-priority.ts ที่เดียว (ตัวเดียวกับที่ kpi/compute.ts ใช้) เพราะมีกฎ
  // "เลื่อนฐาน" เมื่อระดับถูกยกขึ้นหลังเส้นตายเดิมผ่านไปแล้ว — ดู docs/adr/0018 · ห้ามเรียก
  // addBusinessMinutes(createdAt, ...) ตรง ๆ ที่นี่อีก ไม่งั้นธงบนกระดานกับตัวเลข KPI จะแยกจากกัน
  const rawResolveDue = resolveDueDate(r.createdAt, slaMinutesFor(sla.resolveMinutes, r.priority, sla.defaultMinutes), r.priorityChangedAt, businessHours);
  const slaResolveDue = pausedMinutes > 0 ? addBusinessMinutes(rawResolveDue, pausedMinutes, businessHours) : rawResolveDue;
  // งาน HIS/CRM: **วันที่โปรแกรมเมอร์ประเมินเองชนะ SLA ตายตัวเสมอเมื่อมีค่า** (ตกลงกับผู้ใช้ 2569-09-21)
  // เหตุผล: บั๊กมีตั้งแต่จบใน 10 นาทีถึงต้องรื้อ query เป็นวัน ไม่มีตัวเลขตายตัวไหนถูกสำหรับทุกใบ คนเดียว
  // ที่รู้คือคนที่เปิดโค้ดดูแล้ว — ซึ่งคือสิ่งที่ committedDueDate มีไว้ทำอยู่แล้ว (docs/adr/0012) แต่เดิม
  // เป็นแค่ป้ายประดับ ไม่มีผลกับอะไรเลย ขณะที่ธงแดงบนการ์ดมาจากตัวเลขที่ไม่มีใครเชื่อ · SLA ยังทำหน้าที่
  // เป็นเพดานสำหรับใบที่ยังไม่มีใครประเมิน (ซึ่งควรแดงจริง เพราะไม่มีใครแตะ)
  // ผู้แจ้งเห็นวันนี้ที่หน้าติดตามและทุกการแก้มี audit log — การเลื่อนวันจึงไม่ใช่การแอบต่อเวลา
  const committedDue = isProgrammerStream(r.stream.code) && r.committedDueDate
    // วันลาของโปรแกรมเมอร์ที่กรอกหลังรับเรื่อง เลื่อนวันที่ประเมินไว้ (กติกาเดียวกับวันส่งของงานกราฟิก)
    ? computeEffectiveDueDate(r.committedDueDate, pausedMinutes, businessHours, r.respondedAt ?? r.createdAt)
    : null;
  const resolveDueMs = (committedDue ?? slaResolveDue).getTime();
  const responseDueMs = respondDueDate(r.createdAt, slaMinutesFor(sla.respondMinutes, r.priority, sla.defaultMinutes), r.priorityChangedAt, r.respondedAt, businessHours).getTime();
  const open = OPEN.has(r.status);
  // ข้อความล่าสุดที่ผู้แจ้งพิมพ์เองจากหน้าติดตาม (authorEmail = null) — ใช้ติดป้ายบนกระดาน
  const reporterRepliedAt = (r.comments ?? [])
    .filter((c) => c.authorEmail == null)
    .reduce<Date | null>((latest, c) => (latest && latest > c.createdAt ? latest : c.createdAt), null);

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
    impact: r.impact,
    urgency: r.urgency,
    urgencyAssessedAt: r.urgencyAssessedAt ? r.urgencyAssessedAt.toISOString() : null,
    urgencyAssessedByEmail: r.urgencyAssessedByEmail,
    status: r.status,
    incidentDate: r.incidentDate ? r.incidentDate.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    closedAt: r.closedAt ? r.closedAt.toISOString() : null,
    dueDate: new Date(resolveDueMs).toISOString(),
    overdue: open && now > resolveDueMs,
    responseDueDate: new Date(responseDueMs).toISOString(),
    respondedAt: r.respondedAt ? r.respondedAt.toISOString() : null,
    responseOverdue: open && !r.respondedAt && now > responseDueMs,
    pausedMinutes,
    assignedToEmail: r.assignedToEmail,
    resolutionNote: r.resolutionNote,
    extraData: (r.extraData as Record<string, { label: string; value: unknown }> | null) ?? null,
    attachments: (r.attachments ?? []).map((p) => signed[p] ?? null),
    convertedTicketId: r.convertedTicketId,
    convertedTicket: r.convertedTicket ? { ticketNo: r.convertedTicket.ticketNo, status: r.convertedTicket.status } : null,
    streamCode: r.stream.code,
    streamName: r.stream.name,
    streamAccent: r.stream.accent,
    reporterConfirmedAt: r.reporterConfirmedAt ? r.reporterConfirmedAt.toISOString() : null,
    reporterRepliedAt: reporterRepliedAt ? reporterRepliedAt.toISOString() : null,
    committedDueDate: r.committedDueDate ? r.committedDueDate.toISOString() : null,
  };
}
