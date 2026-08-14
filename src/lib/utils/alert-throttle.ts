// Pure logic for alert escalation + digest throttling — no Prisma/IO here so it stays unit-testable
// (mirrors the shape of maintenance-cost.ts / vendor-scorecard.ts).

/** ฟิลด์เดียวที่ใช้ — คัดจาก AlertItem ของ src/lib/alerts.ts เอง เพื่อไม่ต้อง import "server-only" */
export type ThrottleItem = { days?: number | null };

/**
 * เกณฑ์เตือนล่วงหน้า เรียงจากไกลไปใกล้ — **แหล่งเดียวของเลขพวกนี้ ห้ามเขียนซ้ำที่อื่น**
 *
 * 90/60/30 คือเลขที่ CLAUDE.md business rule 4 สัญญาไว้ตั้งแต่ต้น (โค้ดเดิมใช้ `days % 7 === 0`
 * ซึ่งส่งที่ 84/77/70… ไม่เคยตรงกับเอกสารเลย) ส่วน 14/7/3/1/0 คือช่วงท้ายที่ต้องถี่ขึ้น
 * เพราะเวลาเหลือน้อยลงเรื่อย ๆ — ระยะห่างระหว่างเกณฑ์จึงแคบลงตามลำดับ
 */
export const ESCALATION_DAYS = [90, 60, 30, 14, 7, 3, 1, 0] as const;

/**
 * หน้าต่างเตือนล่วงหน้าที่ไกลที่สุด — เริ่มมองเห็นรายการเมื่อเหลือกี่วัน
 * ใช้ร่วมกันระหว่าง src/lib/alerts.ts กับการ์ด "ประกันใกล้หมด" บน dashboard
 * เพื่อไม่ให้สองที่บอกคนละช่วงเวลา
 */
export const WARRANTY_WINDOW_DAYS = ESCALATION_DAYS[0];

/**
 * หน้าต่างเตือนล่วงหน้าของสัญญาบริการ/SLA (contracts) — ใช้ร่วมกันระหว่าง src/lib/alerts.ts
 * กับทุกจุดใน src/app/(main)/contracts และ src/components/contracts ที่โชว์ "ใกล้หมดอายุ"
 * เดิม hardcode `60`/`daysLeft &lt;= 60` แยกกัน 6 จุดใน 5 ไฟล์ ไม่ได้ derive จาก ESCALATION_DAYS
 * เลย ทั้งที่ comment ข้างบนบอกว่า "แหล่งเดียว ห้ามเขียนเลขซ้ำที่อื่น" — รวมมาไว้ที่นี่จุดเดียว
 */
export const CONTRACT_EXPIRY_WINDOW_DAYS = ESCALATION_DAYS[1];

/**
 * เส้นที่นับถอยหลังเลื่อนขั้นมาเป็น "ต้องทำวันนี้" (เลขแดงบนกระดิ่ง)
 *
 * เลือก 30 หลังวัดข้อมูลจริง: หน้าต่าง 30 วันมีประกันใกล้หมด 4 รายการ (90 วัน = 23)
 * เลขแดงจึงยังเล็กพอที่คนจะเชื่อถือ ถ้าใช้ 90 เลขจะบวมจนคนเมิน ซึ่งคือโรคเดิมที่ย้ายที่เฉย ๆ
 */
export const RED_TIER_DAYS = 30;

/**
 * ช่วงที่รายการนี้อยู่ตอนนี้ — คืนเกณฑ์ที่มันข้ามมาแล้วและใกล้ตัวที่สุด
 *
 *   91 → null (ยังไม่ถึงเกณฑ์แรก)   ·   90..61 → 90   ·   60..31 → 60
 *   30..15 → 30   ·   14..8 → 14   ·   7..4 → 7   ·   3..2 → 3   ·   1 → 1   ·   ≤0 → 0
 *
 * ไม่ทราบกำหนด (null/undefined) → null ไม่ใช่ 0 — ของที่ยังไม่กรอกวันที่ไม่ใช่ของด่วน
 * มันคือปัญหาคุณภาพข้อมูล ซึ่งมีกฎของตัวเองอยู่ที่ /health แล้ว
 */
export function alertBucket(days: number | null | undefined): number | null {
  if (days == null) return null;
  if (days <= 0) return 0;
  // ไล่จากเกณฑ์เล็กสุดขึ้นไป แล้วคืนตัวแรกที่ยังครอบ days อยู่ — ได้ช่วงที่ใกล้ตัวที่สุด
  // (ไล่จากมากไปน้อยจะได้ 90 สำหรับทุกค่าที่ ≥ 90 รวมถึง 91 ซึ่งยังไม่ควรเข้าเกณฑ์)
  for (let i = ESCALATION_DAYS.length - 1; i >= 0; i--) {
    const t = ESCALATION_DAYS[i];
    if (days <= t) return t;
  }
  return null;
}

/** รายการนี้ควรนับเข้าเลขแดงบนกระดิ่งไหม — ดู RED_TIER_DAYS ว่าทำไมเป็น 30 */
export function isRedTier(days: number | null | undefined): boolean {
  if (days == null) return false;
  return days <= RED_TIER_DAYS;
}

/**
 * กรองหมวด "นับถอยหลังไกล ๆ" (ประกัน/สัญญา/ใบอนุญาตที่เหลือเวลาเป็นเดือน) ไม่ให้ส่งซ้ำทุกวัน
 * จนกลายเป็น noise — ส่งเฉพาะ**วันที่เพิ่งแตะเกณฑ์** (days ตรงกับตัวใดตัวหนึ่งใน ESCALATION_DAYS)
 *
 * ยกเว้นสองกรณี:
 *   days ≤ 0  → เลยกำหนดแล้ว ส่งทุกวันจนกว่าจะมีคนแก้
 *   days null → ไม่ทราบกำหนด ส่งไปเสมอกันตกหล่น
 */
export function throttleSlowAlert<T extends ThrottleItem>(items: T[]): T[] {
  return items.filter((i) => {
    if (i.days == null) return true;
    if (i.days <= 0) return true;
    return (ESCALATION_DAYS as readonly number[]).includes(i.days);
  });
}
