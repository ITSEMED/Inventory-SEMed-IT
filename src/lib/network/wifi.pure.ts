/**
 * ตรรกะของหน้า WiFi และรหัสอุปกรณ์ (/network/wifi) ที่ไม่ผูกกับหน้าจอหรือฐานข้อมูล — เทสต์ที่ wifi.pure.test.ts
 * หน้าจอ: components/network/nx-wifi-keys.tsx · action: lib/actions/wifi.ts
 */

export const WIFI_SECURITIES = ["WPA2", "WPA3", "OPEN"] as const;
export type WifiSecurity = (typeof WIFI_SECURITIES)[number];
export const WIFI_SECURITY_LABEL: Record<WifiSecurity, string> = { WPA2: "WPA2", WPA3: "WPA3", OPEN: "ไม่มีรหัส" };
export const isWifiSecurity = (v: string): v is WifiSecurity => (WIFI_SECURITIES as readonly string[]).includes(v);

/** รหัสที่ใช้มาเกินกี่เดือนถือว่า "ควรเปลี่ยน" */
export const PASSWORD_OLD_MONTHS = 12;
/** แถบอายุรหัสเต็มหลอดที่กี่เดือน */
export const PASSWORD_METER_MONTHS = 24;

/** ใส่ \ หน้าอักขระพิเศษของรูปแบบ WIFI: (\ ; , : ") — ไม่ใส่แล้วรหัสที่มี ; ทำให้มือถืออ่านรหัสขาดกลาง */
export function escapeWifiField(s: string): string {
  return s.replace(/([\\;,:"])/g, "\\$1");
}

/**
 * ข้อความใน QR ที่กล้องมือถือ (iOS/Android) อ่านแล้วต่อ WiFi ได้ทันที — WIFI:T:<ชนิด>;S:<ชื่อ>;P:<รหัส>;H:true;;
 * WPA2/WPA3 ใช้ T:WPA เหมือนกัน (มือถือเลือกโปรโตคอลเองตอนเชื่อมต่อ) · วงเปิดใช้ T:nopass ไม่ใส่ P
 */
export function wifiQrPayload(input: { ssid: string; security: WifiSecurity; password?: string | null; hidden?: boolean }): string {
  const open = input.security === "OPEN";
  const parts = [`T:${open ? "nopass" : "WPA"}`, `S:${escapeWifiField(input.ssid)}`];
  if (!open) parts.push(`P:${escapeWifiField(input.password ?? "")}`);
  if (input.hidden) parts.push("H:true");
  return `WIFI:${parts.join(";")};;`;
}

/** จำนวนเดือนเต็มจากวันที่เปลี่ยนรหัสถึงวันนี้ (yyyy-mm-dd ทั้งคู่) — ยังไม่ถึงวันที่เดิมของเดือนนี้ยังไม่นับเดือนนั้น */
export function monthsBetween(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split("-").map(Number);
  const [y2, m2, d2] = toISO.split("-").map(Number);
  const m = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  return Math.max(0, m);
}

export function isPasswordOld(security: WifiSecurity, ageMonths: number | null): boolean {
  return security !== "OPEN" && ageMonths != null && ageMonths >= PASSWORD_OLD_MONTHS;
}

export function ageLabel(months: number): string {
  if (months < 1) return "ไม่ถึงเดือน";
  if (months < 12) return `${months} เดือน`;
  const y = Math.floor(months / 12), r = months % 12;
  return `${y} ปี${r ? ` ${r} เดือน` : ""}`;
}

/** หมวดทะเบียนที่มีหน้าตั้งค่าให้ล็อกอิน: Access Control · Access Point · CCTV · อุปกรณ์เครือข่าย */
export const LOGIN_DEVICE_CATEGORY_CODES = ["10", "11", "12", "13"] as const;

/** ของในหมวด 13 ที่ไม่มีหน้าล็อกอิน (ไม่ใช่อุปกรณ์ไฟฟ้า) — ตัดออกจากรายการรหัสเข้าอุปกรณ์ */
const PASSIVE_ITEM_TYPES = ["patch panel", "cable management", "fiber optic panel"];
export function isPassiveItem(itemType: string | null | undefined): boolean {
  return !!itemType && PASSIVE_ITEM_TYPES.includes(itemType.trim().toLowerCase());
}

export type DeviceGroup = "fw" | "sw" | "ap" | "ac" | "cam" | "other";
export const DEVICE_GROUP_LABEL: Record<DeviceGroup, string> = {
  fw: "ไฟร์วอลล์ / เราเตอร์", sw: "สวิตช์", ap: "Access Point", ac: "สแกนนิ้ว / ประตู", cam: "กล้อง / NVR", other: "อื่น ๆ",
};

export function deviceGroup(categoryCode: string, itemType: string | null | undefined): DeviceGroup {
  if (categoryCode === "10") return "ac";
  if (categoryCode === "11") return "ap";
  if (categoryCode === "12") return "cam";
  const t = (itemType ?? "").toLowerCase();
  if (t.includes("switch")) return "sw";
  if (t.includes("firewall") || t.includes("router")) return "fw";
  return "other";
}

/** ชื่อสาขาแบบสั้นสำหรับชิปกรอง — ตัดคำนำหน้าที่ซ้ำกันทุกสาขา (ชื่อเต็มยังแสดงในหัวกลุ่ม) */
export function siteShortName(name: string): string {
  const n = name.trim();
  if (n.startsWith("โรงพยาบาล")) return "โรงพยาบาล";
  if (n.startsWith("โรงเรียน")) return "โรงเรียน";
  return n.replace(/^คลินิก(สาขา)?/, "").trim() || n;
}

/** ค้นแบบไม่สนตัวพิมพ์ ทุกคำในช่องค้นหาต้องเจอ (คำละที่ได้) */
export function matchesQuery(haystack: (string | null | undefined)[], query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const h = haystack.filter(Boolean).join(" ").toLowerCase();
  return words.every((w) => h.includes(w));
}
