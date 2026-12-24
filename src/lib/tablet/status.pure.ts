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

/**
 * Tablet Name จริงของเครื่อง: ชื่อที่ตั้งไว้ (deviceName) → ถ้าไม่มีใช้ "NO" ในข้อมูลเฉพาะของแท็บเล็ต (numberLabel จากทะเบียนเดิม) → ไม่มีทั้งคู่ = null
 */
export function effectiveTabletName(deviceName: string | null | undefined, numberLabel: string | null | undefined): string | null {
  return deviceName?.trim() || numberLabel?.trim() || null;
}

/** ชื่อที่แสดง = Tablet Name (01, 02 … 30) ถ้ายังไม่ตั้งใช้รหัสทรัพย์สินแทน */
export function tabletDisplayName(name: string | null | undefined, assetCode: string): string {
  return name?.trim() || assetCode;
}

/** คีย์เทียบชื่อซ้ำ: ตัวเลขล้วนเทียบตามค่า ("1" = "01") นอกนั้นไม่สนตัวพิมพ์ */
export function tabletNameKey(name: string): string {
  const t = name.trim();
  return /^\d+$/.test(t) ? String(parseInt(t, 10)) : t.toLowerCase();
}

/** ชื่อถัดไปที่ว่าง: เลขน้อยสุดที่ยังไม่มีคนใช้ เติม 0 นำหน้าให้ครบ 2 หลัก (01, 02 … 30) */
export function nextTabletName(existing: (string | null | undefined)[]): string {
  const used = new Set(existing.filter((n): n is string => !!n?.trim()).map(tabletNameKey));
  let n = 1;
  while (used.has(String(n))) n++;
  return String(n).padStart(2, "0");
}

export type TabletSortKey = "number_asc" | "number_desc" | "status";

/** ใช้งานอยู่ → รอตรวจสอบ → ว่าง (ตามสเปกเดิม) */
const STATUS_ORDER: Record<TabletStatus, number> = { PENDING: 0, WAIT: 1, AVAILABLE: 2 };

export function sortTablets<T extends { number: string; name?: string | null; status: TabletStatus }>(rows: T[], key: TabletSortKey): T[] {
  const out = [...rows];
  const label = (r: T) => tabletDisplayName(r.name, r.number);
  if (key === "number_desc") return out.sort((a, b) => naturalCompare(label(b), label(a)));
  if (key === "status") return out.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || naturalCompare(label(a), label(b)));
  return out.sort((a, b) => naturalCompare(label(a), label(b)));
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
