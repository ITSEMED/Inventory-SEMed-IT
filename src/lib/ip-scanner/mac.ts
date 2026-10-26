import { OUI_PACKED, OUI_VENDORS } from "./oui.generated";

/**
 * MAC ในระบบนี้เป็นข้อความอิสระ — ทะเบียนอุปกรณ์เก็บตามที่คนพิมพ์ (aa-bb-…, AABB.CCDD.EEFF, มีช่องว่าง)
 * Windows/Agent ส่งแบบ "AA-BB-CC-DD-EE-FF" ส่วน FortiGate ส่งแบบ "aa:bb:cc:dd:ee:ff"
 * จึงต้องแปลงเป็นรูปเดียวกันทุกครั้งก่อนเทียบ — ห้ามเทียบสตริงดิบ
 */

/** 12 หลักฐาน 16 ตัวพิมพ์ใหญ่ ไม่มีตัวคั่น — ใช้เป็น key ตอนเทียบ · ไม่ใช่ MAC ของเครื่องจริง → null */
export function macKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const hex = raw.replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  if (hex.length !== 12) return null;
  if (hex === "000000000000" || hex === "FFFFFFFFFFFF") return null;
  // บิตแรกของ octet แรก = multicast/broadcast ไม่ใช่การ์ดแลนของเครื่องใด
  if (parseInt(hex.slice(0, 2), 16) & 1) return null;
  return hex;
}

/** รูปที่แสดงและเก็บลงฐานข้อมูล "AA:BB:CC:DD:EE:FF" */
export function normalizeMac(raw: unknown): string | null {
  const k = macKey(raw);
  return k ? k.match(/../g)!.join(":") : null;
}

/**
 * MAC ที่ตั้งเอง (locally administered) — มือถือ/โน้ตบุ๊กรุ่นใหม่สุ่ม MAC ต่อ Wi-Fi แต่ละวงและเปลี่ยนเป็นระยะ
 * หน้าสแกนแยกเป็นกลุ่ม "สุ่ม MAC (อุปกรณ์ส่วนตัว)" ไม่นับเป็น "ไม่รู้จัก" (ผู้ใช้ตกลง 2569-10-26)
 * ระวัง: VM บางตัวก็ใช้ MAC แบบนี้ — ถ้าตรงทะเบียน การตรงทะเบียนชนะเสมอ (match.ts)
 */
export function isLocallyAdministered(raw: unknown): boolean {
  const k = macKey(raw);
  return k != null && (parseInt(k.slice(0, 2), 16) & 2) !== 0;
}

let ouiMap: Map<string, string> | null = null;

/** ชื่อผู้ผลิตจาก 6 หลักแรก (ตารางคัดเฉพาะยี่ห้อที่พบในองค์กร — scripts/gen-oui.mjs) · ไม่รู้/สุ่ม → null */
export function vendorOf(raw: unknown): string | null {
  const k = macKey(raw);
  if (!k || isLocallyAdministered(k)) return null;
  if (!ouiMap) {
    ouiMap = new Map();
    for (const item of OUI_PACKED.split(";")) {
      if (item.length > 6) ouiMap.set(item.slice(0, 6), OUI_VENDORS[parseInt(item.slice(6), 36)]);
    }
  }
  return ouiMap.get(k.slice(0, 6)) ?? null;
}
