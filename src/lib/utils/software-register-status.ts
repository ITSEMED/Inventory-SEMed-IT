/**
 * สถานะแสดงผลของทะเบียนซอฟต์แวร์ — คำนวณจาก expiryDate เทียบกับวันนี้ ไม่ได้เก็บใน DB โดยตรง
 * (DB เก็บแค่ status active/cancelled + renewalRequested flag) ยึดตามรูปแบบ src/lib/asset-status.ts
 */
export type DerivedRegisterStatus = "active" | "nearExpiry" | "pendingRenewal" | "expired" | "cancelled";

const MS_PER_DAY = 86_400_000;

export function deriveRegisterStatus(
  entry: { status: "active" | "cancelled"; expiryDate: Date | null; isPerpetual: boolean; renewalRequested: boolean },
  now: Date,
): DerivedRegisterStatus {
  if (entry.status === "cancelled") return "cancelled";
  if (entry.isPerpetual || !entry.expiryDate) return "active";
  const daysLeft = Math.floor((entry.expiryDate.getTime() - now.getTime()) / MS_PER_DAY);
  if (daysLeft < 0) return "expired";
  if (entry.renewalRequested) return "pendingRenewal";
  if (daysLeft <= 90) return "nearExpiry";
  return "active";
}

export const REGISTER_STATUS_LABEL: Record<DerivedRegisterStatus, string> = {
  active: "ใช้งานอยู่",
  nearExpiry: "ใกล้หมดอายุ",
  pendingRenewal: "รอต่ออายุ",
  expired: "หมดอายุแล้ว",
  cancelled: "ยกเลิกใช้งาน",
};

/** ชื่อ variant ของ <Badge> ตรงกับ key ของ DerivedRegisterStatus พอดี (ดู badge.tsx) */
export const REGISTER_STATUS_BADGE_VARIANT: Record<DerivedRegisterStatus, DerivedRegisterStatus> = {
  active: "active", nearExpiry: "nearExpiry", pendingRenewal: "pendingRenewal", expired: "expired", cancelled: "cancelled",
};
