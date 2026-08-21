// สถานะผู้จำหน่าย — แยกจาก actions/vendor.ts เพราะไฟล์ "use server" export ได้แต่ async function
// (แพตเทิร์นเดียวกับ contract-kind.ts / asset-status.ts)

export type VendorStatus = "active" | "inactive" | "blacklist";

export const VENDOR_STATUSES: VendorStatus[] = ["active", "inactive", "blacklist"];

export const VENDOR_STATUS_LABEL: Record<VendorStatus, string> = {
  active: "ใช้งานอยู่",
  inactive: "เลิกใช้แล้ว",
  blacklist: "บัญชีดำ",
};

/** ป้ายสถานะ: ใช้งาน = ปกติ(เขียว) · เลิกใช้ = จาง · บัญชีดำ = แดง (ดู badge.tsx) */
export const VENDOR_STATUS_BADGE_VARIANT: Record<VendorStatus, "active" | "retired" | "lost"> = {
  active: "active",
  inactive: "retired",
  blacklist: "lost",
};

export function isVendorStatus(v: string): v is VendorStatus {
  return (VENDOR_STATUSES as string[]).includes(v);
}
