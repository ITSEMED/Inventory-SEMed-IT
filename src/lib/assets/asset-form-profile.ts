import { addMonthsISO, DEFAULT_POLICY } from "@/lib/policy/policy.pure";

/**
 * แต่ละหมวดของหน้าต่างเพิ่ม/แก้ไขอุปกรณ์แสดงช่องอะไร ในกลุ่มไหน — pure ไม่มี React ใช้ร่วม asset-form.tsx และเทสต์
 * แบบที่ผู้ใช้เลือก: docs/mockups/asset-form-dialog-nx.html (แบบ A, 2569-10-26)
 *
 * ลำดับกลุ่มทุกหมวด: ตัวเครื่อง → เฉพาะหมวด → อยู่ที่ไหน → สถานะ → ซื้อ & ประกัน (พับ) → อื่น ๆ (พับ)
 * ช่องที่ตัดสินว่า "ไม่ใช้กับหมวดนี้" ยังเก็บค่าเดิมไว้ในฟอร์ม (บันทึกกลับค่าเดิม ไม่ล้าง) และถ้ามีค่าอยู่จะขึ้นใน "อื่น ๆ"
 * ตัวเลข % ในคอมเมนต์ = สัดส่วนเครื่องที่กรอกช่องนั้นจริงบน production วันที่ 2569-10-26
 */

/** ปุ่มเลือกประเภท — ค่าต้องตรงกับที่บันทึกอยู่จริง (ตัวกรองในหน้ารายการจัดกลุ่มตามข้อความ) · ค่าอื่นเลือก "อื่น ๆ" แล้วพิมพ์เอง */
export const TYPE_PRESETS: Record<string, string[]> = {
  "01": ["PC", "Notebook", "AIO", "Mini PC", "SERVER"],
  "03": ["Mouse", "Mouse Wireless", "Keyboard", "SET Mouse + Keyboard"],
  "10": ["Access Control", "Time Attendance"],
  "11": ["Indoor", "Outdoor"],
  "12": ["NVR", "DVR", "IP Camera", "Analog Camera"],
  "13": ["Firewall", "Router", "Router 4G", "Switch POE", "Switch Non-POE", "Patch Panel"],
  "14": ["Laser Printer", "Multifunction Laser Printer", "Multifunction Inkjet", "Barcode Printer", "Office Laser Printer", "Dot Matrix Printer"],
};
/** ป้ายบนปุ่ม (ค่าที่บันทึกยังเป็นตัวเดิม) */
export const TYPE_CHIP_LABEL: Record<string, string> = { SERVER: "Server" };

/** หมวดที่ "ประเภท" แทบไม่มีใครกรอก (0–8%) — ย้ายเข้า "อื่น ๆ" · หมวดที่ไม่อยู่ทั้งสองชุดใช้ช่องพิมพ์ค้น (เช่นอุปกรณ์เสริม) */
const TYPE_FOLDED = new Set(["02", "05", "06", "07", "08", "09", "15"]);

export type TypeMode = "chips" | "combo" | "fold";
export function typeMode(code: string): TypeMode {
  if (TYPE_PRESETS[code]) return "chips";
  return TYPE_FOLDED.has(code) ? "fold" : "combo";
}
export function typeLabel(code: string): string {
  return code === "01" ? "ชนิดเครื่อง" : code === "11" ? "ติดตั้ง" : "ประเภท";
}

/** ชื่ออุปกรณ์ขึ้นในกลุ่มตัวเครื่องเฉพาะหมวดที่ใช้จริง (คอม 94% · AP 87% · เครือข่าย 22%) ที่เหลือ ≤7% พับไว้ */
const NAME_PRIMARY = new Set(["01", "11", "13"]);
export const namePrimary = (code: string): boolean => NAME_PRIMARY.has(code);
export function nameLabel(code: string): string | null {
  if (code === "01") return "ชื่อเครื่อง (Hostname)";
  if (code === "11") return "ชื่ออุปกรณ์ (SSID / ชื่อในคอนโทรลเลอร์)";
  return null;
}

export type NetField =
  | "label" | "ipAddress" | "port" | "deviceNumber" | "macAddress" | "loginUser" | "loginPass"
  | "hikconnectPass" | "firmwareVersion" | "simNumber" | "simRenewalDate";
export const NET_FIELDS: NetField[] = ["label", "ipAddress", "port", "deviceNumber", "macAddress", "loginUser", "loginPass", "hikconnectPass", "firmwareVersion", "simNumber", "simRenewalDate"];

/** Router / Router 4G — มีซิมและ ISP · ประเภทอื่นของหมวดเครือข่าย (Switch/Firewall/Patch Panel) ไม่มี */
export const isRouterType = (itemType: string | null | undefined): boolean => /router|4g/i.test(itemType ?? "");

/**
 * ช่องเครือข่ายที่ขึ้นในกลุ่ม "เฉพาะหมวด" ตามลำดับ — ที่ไม่อยู่ในรายการคือไม่ใช้กับหมวดนี้
 * printerOnNetwork: เครื่องพิมพ์เลือก "เครือข่าย" แล้ว (USB = ไม่มีช่อง IP)
 */
export function netFieldsFor(code: string, itemType: string | null | undefined, printerOnNetwork = false): NetField[] {
  const login: NetField[] = ["loginUser", "loginPass"];
  switch (code) {
    case "01": return ["ipAddress"];
    case "06": return ["ipAddress", ...login];
    case "10": return ["label", "ipAddress", "port", "deviceNumber", ...login];
    case "11": return ["ipAddress", "macAddress", ...login, "port"];
    case "12": return ["ipAddress", "port", ...login, "hikconnectPass", "macAddress"];
    case "13": return ["ipAddress", "macAddress", ...login, "port", "firmwareVersion", ...(isRouterType(itemType) ? (["simNumber", "simRenewalDate"] as NetField[]) : [])];
    case "14": return printerOnNetwork ? ["ipAddress", "macAddress", ...login] : [];
    default: return [];
  }
}
/** หมวดที่ฟอร์มมีกลุ่ม ISP: อุปกรณ์เครือข่ายประเภท Router — หมวดเดิมที่เคยมี (10/11) ขึ้นเฉพาะเครื่องที่มีข้อมูล ISP อยู่แล้ว */
export function showIsp(code: string, itemType: string | null | undefined, hasIspData: boolean): boolean {
  if (code === "13" && isRouterType(itemType)) return true;
  return ["10", "11", "13"].includes(code) && hasIspData;
}
export function portLabel(code: string): string {
  return code === "10" ? "Port" : "พอร์ตหน้าจัดการ";
}

/**
 * ลิงก์ "เปิดหน้าจัดการ" ของอุปกรณ์ที่มีหน้าเว็บตั้งค่า (AP กล้อง/NVR สวิตช์ เครื่องพิมพ์ ระบบเข้าออก โทรศัพท์ IP)
 * พอร์ต 443 = https · หมวด 10 "Port" คือพอร์ตของเครื่องสแกน ไม่ใช่หน้าเว็บ จึงไม่ใส่ในลิงก์ · คอม/มือถือไม่มีหน้าจัดการ → null
 */
export function adminUrl(code: string, ip: string | null | undefined, port: number | null | undefined): string | null {
  if (!["06", "10", "11", "12", "13", "14"].includes(code)) return null;
  const host = ip?.trim();
  if (!host || !/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  const p = code === "10" ? null : port;
  if (p === 443) return `https://${host}`;
  return p && p !== 80 ? `http://${host}:${p}` : `http://${host}`;
}

/** ชื่อกลุ่ม "เฉพาะหมวด" — null = หมวดนี้ไม่มีกลุ่มแยก */
export function categoryGroupTitle(code: string): string | null {
  switch (code) {
    case "01": return "สเปค & ระบบ";
    case "05": return "แบตเตอรี่";
    case "06": return "โทรศัพท์";
    case "07": case "09": return "เบอร์ & ซิม";
    case "10": case "11": case "12": case "13": return "เครือข่าย & ล็อกอิน";
    case "14": return "เครื่องพิมพ์ & เครือข่าย";
    default: return null;
  }
}

/** วันครบกำหนดเปลี่ยนแบต UPS = วันติดตั้ง + รอบเปลี่ยนแบต (ค่าเดียวกับ addBatteryReplacement, ตั้งที่ /settings/policies) — yyyy-mm-dd ทั้งเข้าและออก
 *  วันที่ไม่มีในเดือนปลายทาง (29 ก.พ. ฯลฯ) ปัดเป็นวันสุดท้ายของเดือน ไม่ล้นไปเดือนถัดไป */
export function upsNextDue(installedISO: string, months: number = DEFAULT_POLICY.upsBatteryMonths): string {
  return addMonthsISO(installedISO, months);
}
