// Pure logic for alert escalation + digest throttling — no Prisma/IO here so it stays unit-testable
// (mirrors the shape of maintenance-cost.ts / vendor-scorecard.ts).

/** ฟิลด์เดียวที่ใช้ — คัดจาก AlertItem ของ src/lib/alerts.ts เอง เพื่อไม่ต้อง import "server-only" */
export type ThrottleItem = { days?: number | null };

/**
 * เกณฑ์เตือนล่วงหน้า (วันส่งสรุปซ้ำ) · หน้าต่างเตือนต่อหมวด · เส้นเลขแดง — ตั้งได้ที่ /settings/policies
 * (ค่าเริ่มต้นอยู่ที่ DEFAULT_POLICY ใน lib/policy/policy.pure.ts — เดิม 90/60/30/14/7/3/1/0 ฝังไว้ที่นี่)
 *
 * ฟังก์ชันในไฟล์นี้รับค่าจาก policy เป็นพารามิเตอร์เสมอ ไม่มีค่าคงที่ให้ import แล้ว
 * (ตั้งใจ: ถ้ามีค่าคงที่ จุดใหม่จะเผลอใช้ค่าเดิมแทนค่าที่แอดมินตั้ง โดย tsc/เทสต์ไม่ฟ้อง)
 * ฝั่ง server: `await getPolicy()` (policy-server.ts) · ฝั่ง client: `usePolicy()` (components/policy-provider.tsx)
 */

/**
 * ช่วงที่รายการนี้อยู่ตอนนี้ — คืนเกณฑ์ที่มันข้ามมาแล้วและใกล้ตัวที่สุด
 *
 *   91 → null (ยังไม่ถึงเกณฑ์แรก)   ·   90..61 → 90   ·   60..31 → 60
 *   30..15 → 30   ·   14..8 → 14   ·   7..4 → 7   ·   3..2 → 3   ·   1 → 1   ·   ≤0 → 0
 *
 * ไม่ทราบกำหนด (null/undefined) → null ไม่ใช่ 0 — ของที่ยังไม่กรอกวันที่ไม่ใช่ของด่วน
 * มันคือปัญหาคุณภาพข้อมูล ซึ่งมีกฎของตัวเองอยู่ที่ /health แล้ว
 */
export function alertBucket(days: number | null | undefined, escalationDays: readonly number[]): number | null {
  if (days == null) return null;
  if (days <= 0) return 0;
  // ไล่จากเกณฑ์เล็กสุดขึ้นไป แล้วคืนตัวแรกที่ยังครอบ days อยู่ — ได้ช่วงที่ใกล้ตัวที่สุด
  // (ไล่จากมากไปน้อยจะได้ 90 สำหรับทุกค่าที่ ≥ 90 รวมถึง 91 ซึ่งยังไม่ควรเข้าเกณฑ์)
  for (let i = escalationDays.length - 1; i >= 0; i--) {
    const t = escalationDays[i];
    if (days <= t) return t;
  }
  return null;
}

/**
 * รายการนี้ควรนับเข้าเลขแดงบนกระดิ่งไหม — `redTierDays` = policy.redTierDays
 * (ค่าเริ่มต้น 30 เลือกหลังวัดข้อมูลจริง: 30 วันมีประกันใกล้หมด 4 รายการ (90 วัน = 23) เลขแดงจึงเล็กพอที่คนจะเชื่อถือ
 * ถ้าใช้ 90 เลขจะบวมจนคนเมิน)
 */
export function isRedTier(days: number | null | undefined, redTierDays: number): boolean {
  if (days == null) return false;
  return days <= redTierDays;
}

/**
 * กรองหมวด "นับถอยหลังไกล ๆ" (ประกัน/สัญญา/ใบอนุญาตที่เหลือเวลาเป็นเดือน) ไม่ให้ส่งซ้ำทุกวัน
 * จนกลายเป็น noise — ส่งเฉพาะ**วันที่เพิ่งแตะเกณฑ์** (days ตรงกับตัวใดตัวหนึ่งใน policy.escalationDays)
 *
 * ยกเว้นสองกรณี:
 *   days ≤ 0  → เลยกำหนดแล้ว ส่งทุกวันจนกว่าจะมีคนแก้
 *   days null → ไม่ทราบกำหนด ส่งไปเสมอกันตกหล่น
 */
export function throttleSlowAlert<T extends ThrottleItem>(items: T[], escalationDays: readonly number[]): T[] {
  return items.filter((i) => {
    if (i.days == null) return true;
    if (i.days <= 0) return true;
    return escalationDays.includes(i.days);
  });
}
