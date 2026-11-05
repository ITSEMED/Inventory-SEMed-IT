import { addBusinessMinutes, type BusinessHoursConfig, withStreamLeave } from "@/lib/business-hours";
import { mergeStreamSla, slaMinutesFor } from "@/lib/stream-sla";
import { computeRequestPausedMinutes } from "@/lib/work-pause";
import { isProgrammerStream } from "@/lib/programmer-workflow";
import type { TicketConfig } from "@/lib/ticket-config";

/** สถานะที่นาฬิกาหยุดแล้ว (ส่งต่อ/ส่งมอบไปแล้ว รอฝ่ายอื่น) — ไม่นับเป็นงานค้างของผู้รับผิดชอบ */
export const REQUEST_CLOCK_STOPPED_STATUSES: ReadonlySet<string> = new Set(["converted", "testing"]);

export type OverdueRequestInput = {
  priority: string;
  createdAt: Date;
  respondedAt: Date | null;
  stream: { code: string; slaResolveMinutes: unknown; slaRespondMinutes: unknown; slaDefaultMinutes: number | null };
  pauses: { startedAt: Date; endedAt: Date | null }[];
  /** null = ยังไม่จบ ให้เทียบกับเวลาปัจจุบัน */
  finishedAt: Date | null;
};

/**
 * คำร้องเกินกำหนดจริงไหม — ใช้ mergeStreamSla ตัวเดียวกับกระดาน/KPI เสมอ
 * it_support วัดที่เส้นตายแก้เสร็จ (M2) หักเวลาที่หยุดนาฬิกา · HIS/CRM วัดที่เส้นตายตอบรับ (P1) ไม่หัก
 * (การรับเรื่องเกิดก่อนจะรู้ว่าต้องหยุดรออะไร) — ตรงกับชิปบนบอร์ดจริง ห้ามคำนวณ SLA เองแยกจากนี้
 *
 * ย้ายมาจาก closure ใน service-desk-overview.ts (2569-10-07) ให้ภาพรวม Service Desk และการ์ดต้อนรับ (my-work.ts) ใช้ตัวเดียวกัน
 */
export function isRequestOverdue(
  r: OverdueRequestInput,
  ctx: { cfg: Pick<TicketConfig, "slaResolveMinutes" | "slaDefaultMinutes" | "slaRespondMinutes">; bh: BusinessHoursConfig; now: number },
): boolean {
  const sla = mergeStreamSla(r.stream, ctx.cfg);
  // วันลาของผู้ให้บริการของช่องนี้ — ตัวเดียวกับกระดาน/KPI
  const bh = withStreamLeave(ctx.bh, r.stream.code);
  if (isProgrammerStream(r.stream.code)) {
    const due = addBusinessMinutes(r.createdAt, slaMinutesFor(sla.respondMinutes, r.priority, sla.defaultMinutes), bh).getTime();
    if (r.respondedAt) return r.respondedAt.getTime() > due;
    return ctx.now > due;
  }
  const pausedMinutes = computeRequestPausedMinutes(r.pauses, { hardStop: r.finishedAt ?? new Date(ctx.now), cfg: bh });
  const rawDue = addBusinessMinutes(r.createdAt, slaMinutesFor(sla.resolveMinutes, r.priority, sla.defaultMinutes), bh);
  const due = (pausedMinutes > 0 ? addBusinessMinutes(rawDue, pausedMinutes, bh) : rawDue).getTime();
  if (r.finishedAt) return r.finishedAt.getTime() > due;
  return ctx.now > due;
}
