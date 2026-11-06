// ชนิดรายการในถังขยะ + ค่าตั้งของการล้างอัตโนมัติ — pure (ใช้ได้ทั้ง server, client และเทสต์)

export type TrashKind = "employee" | "department" | "software" | "request" | "procurement" | "asset" | "access_request" | "design_request" | "idea" | "budget_project" | "expense" | "budget_line" | "pm_batch" | "pm_schedule" | "contract" | "rca_case" | "price_comparison" | "signage_screen" | "signage_media" | "purchase_requisition";

/** AppSetting: จำนวนวันที่เก็บในถังขยะก่อนลบถาวรอัตโนมัติ · "0" = ปิด · ไม่มีแถว = ค่าเริ่มต้นด้านล่าง */
export const TRASH_AUTO_PURGE_KEY = "trash_auto_purge_days";
/** ผู้ใช้เลือก 30 วัน (2569-11-06) */
export const TRASH_AUTO_PURGE_DEFAULT = 30;
export const TRASH_AUTO_PURGE_CHOICES = [0, 30, 60, 90] as const;

/** อ่านค่าจาก AppSetting.value — ค่าที่ไม่อยู่ในตัวเลือกถือเป็นค่าเริ่มต้น (กันค่าเพี้ยนไปลบเร็วกว่าที่ตั้งใจ) */
export function parseAutoPurgeDays(raw: string | null | undefined): number {
  if (raw == null || raw.trim() === "") return TRASH_AUTO_PURGE_DEFAULT; // Number("") = 0 จะกลายเป็น "ปิด" เงียบ ๆ
  const n = Number(raw);
  return (TRASH_AUTO_PURGE_CHOICES as readonly number[]).includes(n) ? n : TRASH_AUTO_PURGE_DEFAULT;
}

/** ช่วงอายุในถังขยะที่หน้าเว็บแบ่งแสดง (นับเป็นวันตามปฏิทินไทย) */
export type TrashAgeBucket = "new" | "mid" | "old";
export function trashAgeBucket(days: number): TrashAgeBucket {
  return days <= 30 ? "new" : days <= 90 ? "mid" : "old";
}

/** อีกกี่วันจะถูกลบเอง (0 = รอบถัดไป) · null = ปิดการล้างอัตโนมัติ */
export function autoPurgeDaysLeft(daysInTrash: number, autoDays: number): number | null {
  if (!autoDays) return null;
  return Math.max(0, autoDays - daysInTrash);
}
