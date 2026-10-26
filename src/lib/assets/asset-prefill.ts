import type { AssetFormState } from "@/lib/assets/asset-form-types";

/**
 * ช่องที่เป็น "เอกลักษณ์ของชิ้นนั้น" — ต้องล้างทุกครั้งที่คัดลอกฟอร์มไปทำชิ้นถัดไป
 * (ช่องอื่นทั้งหมด เช่น ยี่ห้อ/รุ่น/ผู้ขาย/สถานที่/แผนก คงไว้ได้ เพราะของชิ้นถัดไปเหมือนเดิม)
 */
export const IDENTITY_KEYS = [
  "assetId", "serialNo", "remark",
  "imei", "phoneNumber", "deskPhone",
  "anyDeskId", "macAddress", "ipAddress", "port", "deviceNumber",
  "osProductKey", "msProductKey", "anyDeskPass", "ubuntuPass", "omId", "omPass",
  "loginPass", "hikconnectPass",
  "simNumber", "upsBatterySerial",
] as const satisfies readonly (keyof AssetFormState)[];

/** คืนฟอร์มก้อนใหม่ที่ล้างเฉพาะช่องเอกลักษณ์ — ใช้ก่อนเปิดฟอร์มสำหรับชิ้นถัดไป (คัดลอก/บันทึกแล้วเพิ่มอีก) */
export function carryOverFields(f: AssetFormState): AssetFormState {
  const out = { ...f };
  for (const k of IDENTITY_KEYS) (out[k] as string) = "";
  // ชิ้นถัดไปยังไม่เคยติดสติกเกอร์ป้าย — ไม่ carry over ค่า "ติดแล้ว" ของชิ้นก่อนหน้ามาด้วย (คนละเรื่องกับ IDENTITY_KEYS
  // เพราะเป็น boolean ล้างด้วย "" ไม่ได้ ต้องตั้ง false ตรงๆ)
  out.labelAttached = false;
  return out;
}

const PREFILL_KEY_PREFIX = "asset-prefill:";

/** เก็บฟอร์มไว้ให้หน้าหมวดถัดไปอ่าน (ปุ่ม "คัดลอก" จากหน้ารายละเอียด) — ใช้ครั้งเดียวแล้วทิ้ง */
export function writePrefill(categoryCode: string, f: Partial<AssetFormState>): void {
  if (typeof window === "undefined") return;
  try { sessionStorage.setItem(PREFILL_KEY_PREFIX + categoryCode, JSON.stringify(f)); } catch {}
}

/** อ่านค่าที่เตรียมไว้ + ลบทิ้งทันที (one-shot) — เปิดฟอร์มซ้ำครั้งที่สองจะไม่เจอค่าเดิมค้างอยู่ */
export function readPrefill(categoryCode: string): Partial<AssetFormState> | null {
  if (typeof window === "undefined") return null;
  const key = PREFILL_KEY_PREFIX + categoryCode;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    sessionStorage.removeItem(key);
    return JSON.parse(raw) as Partial<AssetFormState>;
  } catch {
    return null;
  }
}
