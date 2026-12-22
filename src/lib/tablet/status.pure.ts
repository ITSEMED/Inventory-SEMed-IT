/**
 * สถานะของแท็บเล็ต — คำนวณจากข้อมูลที่มีอยู่แล้วเสมอ ไม่เก็บซ้ำเป็นคอลัมน์ (กันสถานะเพี้ยนจากกัน)
 *
 *  PENDING   = ใช้งานอยู่ (มีใบยืมที่ยังไม่คืน)
 *  WAIT      = รอตรวจสอบ (Asset.status = repair — ส่งซ่อม/มีปัญหาตอนคืน)
 *  AVAILABLE = ว่าง
 *
 * ลำดับตัดสิน: ถ้ายังถูกยืมอยู่ถือว่าใช้งานอยู่ก่อนเสมอ (เครื่องที่ยืมอยู่เปลี่ยนสถานะเองไม่ได้)
 */
export type TabletStatus = "AVAILABLE" | "PENDING" | "WAIT";

export const TABLET_STATUS_LABEL: Record<TabletStatus, string> = {
  AVAILABLE: "ว่าง",
  PENDING: "ใช้งานอยู่",
  WAIT: "รอตรวจสอบ",
};

/** สถานะเครื่องที่ยืม/เบิกได้ — เหมือน LOANABLE_ASSET_STATUSES ของโมดูลยืม-คืน */
export function deriveTabletStatus(input: { assetStatus: string; hasActiveLoan: boolean }): TabletStatus {
  if (input.hasActiveLoan) return "PENDING";
  if (input.assetStatus === "repair") return "WAIT";
  return "AVAILABLE";
}

/** เรียงเลขเครื่องแบบ natural (T2 มาก่อน T10) */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, "th", { numeric: true, sensitivity: "base" });
}

export type TabletSortKey = "number_asc" | "number_desc" | "status";

/** ใช้งานอยู่ → รอตรวจสอบ → ว่าง (ตามสเปกเดิม) */
const STATUS_ORDER: Record<TabletStatus, number> = { PENDING: 0, WAIT: 1, AVAILABLE: 2 };

export function sortTablets<T extends { number: string; status: TabletStatus }>(rows: T[], key: TabletSortKey): T[] {
  const out = [...rows];
  if (key === "number_desc") return out.sort((a, b) => naturalCompare(b.number, a.number));
  if (key === "status") return out.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || naturalCompare(a.number, b.number));
  return out.sort((a, b) => naturalCompare(a.number, b.number));
}

/** สถานะรวมของ "รายการเบิก" 1 ชุด (หลายเครื่อง = หลายใบยืมที่ใช้ requestGroupToken เดียวกัน) */
export type CheckoutRollup = "PENDING" | "DONE" | "ALERT" | "CANCELLED";

export const CHECKOUT_ROLLUP_LABEL: Record<CheckoutRollup, string> = {
  PENDING: "รอคืน",
  DONE: "คืนแล้ว",
  ALERT: "คืนแล้ว มีเครื่องมีปัญหา",
  CANCELLED: "ยกเลิก",
};

export function rollupCheckout(loans: { status: string; returnedCondition: string | null }[]): CheckoutRollup {
  const live = loans.filter((l) => l.status !== "cancelled");
  if (live.length === 0) return "CANCELLED";
  if (live.some((l) => l.status !== "returned")) return "PENDING";
  return live.some((l) => l.returnedCondition === "damaged") ? "ALERT" : "DONE";
}
