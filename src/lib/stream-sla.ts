import type { TicketConfig } from "@/lib/ticket-config";

/**
 * สูตร "SLA ต่อ RequestStream ทับค่ากลาง" — **ฟังก์ชันบริสุทธิ์ล้วน ไม่แตะ DB และไม่มี "server-only"**
 *
 * แยกออกมาจาก `stream-config.ts` (ซึ่ง `import "server-only"` เพราะคุย prisma) เพราะจุดที่ต้องใช้สูตรนี้
 * มากที่สุดคือ `repairs/requests/row-mapper.ts` ที่แปลงแถวให้ทั้งกระดาน — ถ้าดึง server-only เข้าไป
 * ทั้งสายจะพังตอนรันจริงโดยที่ tsc/test จับไม่ได้ (บทเรียนเดิมของ `business-hours.ts` และ
 * `toBusinessHoursDto` — ดู CLAUDE.md handoff 2569-09-02)
 *
 * ค่ากลางใน AppSetting (ticket_sla_*) เก็บเป็น "ชั่วโมง" จำนวนเต็ม ขั้นต่ำ 1 (ดู ticket-config.ts)
 * ทำให้ตั้ง SLA ตอบรับระดับ 30 นาทีไม่ได้ — คอลัมน์ SLA ของ RequestStream จึงเก็บเป็น "นาที" แทน
 * null ทั้งก้อน = สืบทอดค่ากลางทั้งหมด (แปลงชั่วโมง→นาทีให้)
 */

export type Priority = "high" | "medium" | "low";

export type StreamSla = {
  /** เส้นตาย "แก้ไขเสร็จ" ต่อความเร่งด่วน หน่วยนาที */
  resolveMinutes: Record<Priority, number>;
  /** เส้นตาย "ตอบรับ" ต่อความเร่งด่วน หน่วยนาที — ใช้กับ P1 (request_ack_sla) */
  respondMinutes: Record<Priority, number>;
  defaultMinutes: number;
};

const PRIORITIES: Priority[] = ["high", "medium", "low"];

function readMinuteMap(json: unknown, fallbackHours: Record<Priority, number>): Record<Priority, number> {
  const raw = (json ?? {}) as Partial<Record<Priority, unknown>>;
  const out = {} as Record<Priority, number>;
  for (const p of PRIORITIES) {
    const v = raw[p];
    const n = typeof v === "number" ? v : Number(v);
    // null/ไม่ตั้งค่า/ค่าเสีย → สืบทอดค่ากลาง (แปลงชั่วโมง→นาที) — ไม่ clamp ซ้ำที่นี่ เพราะ
    // ticket-config.ts clamp ค่ากลางไว้แล้ว ส่วนค่าที่ตั้งเองต่อ stream กว้างกว่านั้นได้ตั้งใจ
    // (P1 ต้องตั้ง 30 นาทีได้ ซึ่งต่ำกว่าขั้นต่ำ 1 ชั่วโมงของค่ากลาง)
    out[p] = Number.isFinite(n) && n > 0 ? Math.round(n) : fallbackHours[p] * 60;
  }
  return out;
}

/**
 * รวมค่า SLA เฉพาะ stream เข้ากับค่ากลาง — pure function ล้วน เพื่อให้ `row-mapper.ts` (กระดาน),
 * `kpi/compute.ts` (รายงาน) และเทสต์ ใช้ตรรกะ "null = สืบทอด" เดียวกันเป๊ะ ไม่มีจุดไหนตัดสินเองแยกกัน
 *
 * ⚠️ ถ้าจุดไหนคำนวณเส้นตายเองโดยไม่ผ่านฟังก์ชันนี้ ตัวเลขบนหน้าจอจะไม่ตรงกับตัวเลขที่รายงาน KPI
 * ทันทีที่มีใครตั้งค่า SLA ต่อ stream (เคยเป็นแบบนั้นจริงจนถึง 2569-09-06)
 */
export function mergeStreamSla(
  stream: { slaResolveMinutes: unknown; slaRespondMinutes: unknown; slaDefaultMinutes: number | null } | null,
  base: Pick<TicketConfig, "slaHours" | "slaDefault" | "slaResponseHours">
): StreamSla {
  return {
    resolveMinutes: readMinuteMap(stream?.slaResolveMinutes, base.slaHours),
    respondMinutes: readMinuteMap(stream?.slaRespondMinutes, base.slaResponseHours),
    defaultMinutes: stream?.slaDefaultMinutes && stream.slaDefaultMinutes > 0 ? stream.slaDefaultMinutes : base.slaDefault * 60,
  };
}

/** เส้นตายของความเร่งด่วนหนึ่ง ๆ (นาที) — ระดับที่ไม่รู้จักตกไปใช้ค่าเริ่มต้นของ stream นั้น */
export function slaMinutesFor(map: Record<Priority, number>, priority: string, fallbackMinutes: number): number {
  return map[priority as Priority] ?? fallbackMinutes;
}
