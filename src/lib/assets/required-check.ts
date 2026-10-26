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
  /** ไม่ส่ง = "edit" (ช่องที่มีเฉพาะตอนเพิ่มเครื่อง เช่นแบตลูกแรกของ UPS จะไม่ถูกตรวจ) */
  mode?: "add" | "edit";
};

/**
 * ช่องในตารางย่อยที่ตั้งบังคับได้จากหน้าตั้งค่า (field-defs: SUB_FIELD_CATEGORIES) — เดิมตั้งบังคับไว้แล้วแต่ฟอร์มไม่มีช่อง
 * จึงไม่เคยถูกตรวจ (2569-10-26 เพิ่มช่องในฟอร์มแล้ว) · applies = บังคับเฉพาะเมื่อช่องนั้นมีความหมายกับเครื่องนี้
 */
const SUB_REQUIRED: { key: string; valueKey: string; applies: (code: string, v: Record<string, unknown>, mode: "add" | "edit") => boolean }[] = [
  // ซิมมือถือ/แท็บเล็ต — บังคับเมื่อเครื่องมีเบอร์ (แท็บเล็ตไม่มีซิมไม่ต้องกรอก)
  { key: "simExpiry", valueKey: "simExpiry", applies: (c, v) => ["07", "09"].includes(c) && String(v.phoneNumber ?? "").trim() !== "" },
  // UPS: วันครบกำหนดของแบตลูกแรก มีเฉพาะตอนเพิ่มเครื่อง (หลังจากนั้นจัดการที่ประวัติเปลี่ยนแบต)
  { key: "nextBatteryChangeDate", valueKey: "upsBatteryNext", applies: (c, _v, m) => c === "05" && m === "add" },
  // อุปกรณ์เครือข่าย: เฉพาะ Router ที่มีช่องซิม — Switch/Firewall ไม่มีซิม
  { key: "simRenewalDate", valueKey: "simRenewalDate", applies: (c, v) => c === "13" && /router|4g/i.test(String(v.itemType ?? "")) },
];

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

export function missingRequiredFields({ categoryCode, values, fieldConfig, mode = "edit" }: RequiredCheckInput): MissingField[] {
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
  for (const s of SUB_REQUIRED) {
    const conf = fieldConfig[s.key];
    if (!conf?.required || conf.visible === false || !s.applies(categoryCode, values, mode)) continue;
    const v = values[s.valueKey];
    // key ของผลลัพธ์ = ชื่อช่องในฟอร์ม (id="f-<valueKey>") ให้กดในกล่องสรุปแล้วโฟกัสถูกช่อง
    if (v == null || String(v).trim() === "") out.push({ key: s.valueKey, label: conf.label });
  }
  return out;
}
