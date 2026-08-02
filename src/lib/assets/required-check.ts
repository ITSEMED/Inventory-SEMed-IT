/**
 * ตรวจช่องบังคับของฟอร์มอุปกรณ์ — pure ไม่มี React/IO
 *
 * ของเดิมวนหาช่องที่ว่างแล้ว `toast.error` **ตัวแรกที่เจอ** แล้ว return
 * ผู้ใช้แก้เสร็จกดใหม่ ก็โดนเตือนช่องถัดไปทีละอัน — ฟอร์ม 30–40 ช่องจึงต้องกดวนหลายรอบ
 * ที่นี่คืน **ทุกช่องที่ขาดในครั้งเดียว** เพื่อให้แสดงรวมกันได้และชี้ที่ตัวช่องได้
 */

export type FieldConf = { label: string; required?: boolean; visible?: boolean };

export type RequiredCheckInput = {
  categoryCode: string;
  /** ค่าปัจจุบันของฟอร์ม (เฉพาะช่องฐาน) */
  values: Record<string, unknown>;
  fieldConfig?: Record<string, FieldConf>;
};

/** ช่องที่มีเฉพาะบางหมวด — บังคับในหมวดที่ฟอร์มไม่มีช่องนั้น = ผู้ใช้กรอกไม่ได้เลย */
const ONLY_IN: Record<string, string[]> = {
  screenSize: ["02", "08"], // จอมอนิเตอร์ · ทีวี
  deskPhone: ["06"],        // โทรศัพท์ตั้งโต๊ะ
};

/** ลำดับที่ตรวจ = ลำดับที่แสดงให้ผู้ใช้ ให้ตรงกับลำดับช่องบนฟอร์ม */
const BASE_FIELDS = [
  "deviceName", "itemType", "brand", "series", "serialNo", "location",
  "dateAdded", "warrantyEnd", "purchasePrice", "vendorName",
  "screenSize", "deskPhone", "status",
] as const;

export type MissingField = { key: string; label: string };

export function missingRequiredFields({ categoryCode, values, fieldConfig }: RequiredCheckInput): MissingField[] {
  if (!fieldConfig) return [];
  const out: MissingField[] = [];
  for (const key of BASE_FIELDS) {
    const only = ONLY_IN[key];
    if (only && !only.includes(categoryCode)) continue;
    const conf = fieldConfig[key];
    if (!conf?.required || conf.visible === false) continue;
    const v = values[key];
    if (v == null || String(v).trim() === "") out.push({ key, label: conf.label });
  }
  return out;
}
