/** รหัสผูกจอ 6 หลัก (ขึ้นต้น 0 ได้) — rand คืน [0,1) */
export function newPairCode(rand: () => number): string {
  const n = Math.min(999_999, Math.floor(rand() * 1_000_000));
  return String(n).padStart(6, "0");
}

export const PAIR_TTL_MS = 10 * 60_000;

/** หมดอายุเมื่อ now >= expiresAt (ที่ 10:00 นาทีพอดี = หมดแล้ว) */
export function isPairExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}
