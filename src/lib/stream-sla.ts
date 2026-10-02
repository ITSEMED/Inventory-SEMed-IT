import type { TicketConfig } from "@/lib/ticket-config";

/**
 * สูตร "SLA ต่อ RequestStream ทับค่ากลาง" — **ฟังก์ชันบริสุทธิ์ล้วน ไม่แตะ DB และไม่มี "server-only"**
 *
 * แยกออกมาจาก `stream-config.ts` (ซึ่ง `import "server-only"` เพราะคุย prisma) เพราะจุดที่ต้องใช้สูตรนี้
 * มากที่สุดคือ `repairs/requests/row-mapper.ts` ที่แปลงแถวให้ทั้งกระดาน — ถ้าดึง server-only เข้าไป
 * ทั้งสายจะพังตอนรันจริงโดยที่ tsc/test จับไม่ได้ (บทเรียนเดิมของ `business-hours.ts` และ
 * `toBusinessHoursDto` — ดู CLAUDE.md handoff 2569-09-02)
 *
 * ทั้งค่ากลาง (AppSetting `ticket_sla_*_min` ผ่าน ticket-config.ts) และคอลัมน์ SLA ของ RequestStream
 * เป็น "นาที" เหมือนกันหมด (รวมหน่วยแล้ว 2569-10-03 — เดิมค่ากลางเป็นชั่วโมงขั้นต่ำ 1 ตั้ง 30 นาทีไม่ได้)
 * null ทั้งก้อน = สืบทอดค่ากลางทั้งหมด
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

function readMinuteMap(json: unknown, fallbackMinutes: Record<Priority, number>): Record<Priority, number> {
  const raw = (json ?? {}) as Partial<Record<Priority, unknown>>;
  const out = {} as Record<Priority, number>;
  for (const p of PRIORITIES) {
    const v = raw[p];
    const n = typeof v === "number" ? v : Number(v);
    // null/ไม่ตั้งค่า/ค่าเสีย → สืบทอดค่ากลาง (ticket-config.ts clamp ไว้แล้ว)
    out[p] = Number.isFinite(n) && n > 0 ? Math.round(n) : fallbackMinutes[p];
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
  base: Pick<TicketConfig, "slaResolveMinutes" | "slaDefaultMinutes" | "slaRespondMinutes">
): StreamSla {
  return {
    resolveMinutes: readMinuteMap(stream?.slaResolveMinutes, base.slaResolveMinutes),
    respondMinutes: readMinuteMap(stream?.slaRespondMinutes, base.slaRespondMinutes),
    defaultMinutes: stream?.slaDefaultMinutes && stream.slaDefaultMinutes > 0 ? stream.slaDefaultMinutes : base.slaDefaultMinutes,
  };
}

/** เส้นตายของความเร่งด่วนหนึ่ง ๆ (นาที) — ระดับที่ไม่รู้จักตกไปใช้ค่าเริ่มต้นของ stream นั้น */
export function slaMinutesFor(map: Record<Priority, number>, priority: string, fallbackMinutes: number): number {
  return map[priority as Priority] ?? fallbackMinutes;
}

/** เพดาน SLA ต่อช่อง = 30 วัน (นาที) — ค่าเดียวกับ SLA_MAX_MINUTES ใน ticket-config.ts (ไม่ import มาเพื่อไม่ลาก server-only เข้าไฟล์บริสุทธิ์นี้) */
export const STREAM_SLA_MAX_MINUTES = 30 * 24 * 60;

/**
 * ตรวจค่า SLA ที่ฟอร์มประเภทคำร้องส่งมา — ช่องที่เว้นว่าง (undefined/null) ผ่านเสมอ (= ใช้ค่าตั้งต้น)
 * ช่องที่กรอกต้องเป็นจำนวนเต็ม 1…เพดาน คืนข้อความ error ภาษาไทยหรือ null ถ้าผ่าน
 * (เดิม 0 ถูกทิ้งเงียบ ๆ และค่าเกินเพดานถูกปัดลงเงียบ ๆ — ผู้ใช้เห็น "บันทึกแล้ว" แต่ได้ค่าอื่น)
 */
export function validateStreamSlaInput(
  groups: { label: string; values: Partial<Record<Priority, number | null | undefined>> | null | undefined }[]
): string | null {
  const names: Record<Priority, string> = { high: "ด่วนสูง", medium: "ปกติ", low: "ต่ำ" };
  for (const g of groups) {
    for (const p of PRIORITIES) {
      const v = g.values?.[p];
      if (v == null) continue;
      if (!Number.isInteger(v) || v < 1 || v > STREAM_SLA_MAX_MINUTES) {
        return `SLA ${g.label} (${names[p]}) ต้องเป็นจำนวนเต็ม 1–${STREAM_SLA_MAX_MINUTES.toLocaleString("th-TH")} นาที หรือเว้นว่างไว้`;
      }
    }
  }
  return null;
}
