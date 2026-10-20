/**
 * เพดานช่วงวันของคำขอยืมจากฟอร์มสาธารณะ (/api/loan-request) — pure ไม่มี IO
 *
 * ฟอร์มนี้ไม่ต้องล็อกอิน เดิมไม่จำกัดวันคืนเลย ใครก็ได้ส่งคำขอยืมถึงปี 2600 แล้วเครื่องติดจอง
 * (สถานะ requested นับเป็นการจองที่ชนคิว) จนคนอื่นจองไม่ได้ · ตัวเลขเป็นเพดานกันใช้ผิดทาง ไม่ใช่กฎธุรกิจ
 * — ยืมยาวกว่านี้ให้ IT สร้างใบเอง หรือใช้ปุ่มต่ออายุ (MAX_EXTENSION_DAYS ใน loan-extension.ts)
 */
export const MAX_PUBLIC_LOAN_DAYS = 90;
export const MAX_PUBLIC_LOAN_LEAD_DAYS = 180;

const DAY_MS = 86_400_000;
const dayDiff = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS);

/** คืนข้อความผิดพลาด หรือ null ถ้าผ่าน — วันที่ทั้งหมดเป็นวันล้วน (เที่ยงคืน) แบบเดียวกับ parseDateInput/thTodayDate */
export function publicLoanRangeError(startDate: Date, endDate: Date, today: Date): string | null {
  if (dayDiff(today, startDate) > MAX_PUBLIC_LOAN_LEAD_DAYS) return `จองล่วงหน้าได้ไม่เกิน ${MAX_PUBLIC_LOAN_LEAD_DAYS} วัน`;
  if (dayDiff(startDate, endDate) > MAX_PUBLIC_LOAN_DAYS) return `ยืมได้ครั้งละไม่เกิน ${MAX_PUBLIC_LOAN_DAYS} วัน — ถ้าต้องใช้นานกว่านี้ติดต่อแผนก IT`;
  return null;
}
