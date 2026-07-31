/**
 * แปลงข้อมูลเครื่อง → ข้อความที่พนักงานทั่วไปเข้าใจ ("โน้ตบุ๊ก" ไม่ใช่ "11001003 · PC-10-03")
 *
 * กฎเดียว: หมวดคอมพิวเตอร์ (01) ใช้ itemType เพราะเป็นหมวดเดียวที่มีชนิดย่อยซึ่งพนักงานแยกออก
 * หมวดอื่นใช้ชื่อหมวดตรงๆ
 *
 * ข้อมูล itemType จริงในระบบสะกดไม่สม่ำเสมอ (Mini PC / MINi PC / MINI PC เป็นสิ่งเดียวกัน)
 * และมีข้อมูลเสียปนอยู่ ("กร") จึงต้อง normalize ก่อนเทียบ และ fallback เป็นชื่อหมวดเมื่อไม่รู้จัก
 */
export type LoanDeviceInput = {
  categoryCode: string;
  categoryNameTh: string;
  itemType: string | null;
};

export type LoanDeviceIconKey = "notebook" | "desktop" | "tablet" | "tv" | "printer" | "monitor" | "phone" | "other";

const COMPUTER_CATEGORY = "01";

/** ตัดช่องว่างหัวท้าย ยุบช่องว่างซ้ำ แล้วทำเป็นตัวพิมพ์ใหญ่ — กัน "MINi PC" กับ "Mini PC" แตกเป็นคนละค่า */
function normalizeItemType(raw: string | null): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

const COMPUTER_LABEL: Record<string, string> = {
  NOTEBOOK: "โน้ตบุ๊ก",
  PC: "คอมพิวเตอร์ตั้งโต๊ะ",
  AIO: "ออลอินวัน",
  "MINI PC": "มินิพีซี",
  SERVER: "เซิร์ฟเวอร์",
};

const COMPUTER_ICON: Record<string, LoanDeviceIconKey> = {
  NOTEBOOK: "notebook",
  PC: "desktop",
  AIO: "desktop",
  "MINI PC": "desktop",
  SERVER: "desktop",
};

const CATEGORY_ICON: Record<string, LoanDeviceIconKey> = {
  "01": "desktop",
  "02": "monitor",
  "07": "tablet",
  "08": "tv",
  "09": "phone",
  "14": "printer",
};

export function loanDeviceLabel(a: LoanDeviceInput): string {
  if (a.categoryCode === COMPUTER_CATEGORY) {
    return COMPUTER_LABEL[normalizeItemType(a.itemType)] ?? a.categoryNameTh;
  }
  return a.categoryNameTh;
}

export function loanDeviceIconKey(a: LoanDeviceInput): LoanDeviceIconKey {
  if (a.categoryCode === COMPUTER_CATEGORY) {
    return COMPUTER_ICON[normalizeItemType(a.itemType)] ?? "desktop";
  }
  return CATEGORY_ICON[a.categoryCode] ?? "other";
}

export type LoanDeviceSublabelInput = {
  brand: string | null;
  series: string | null;
  screenSize: string | null;
  deviceName: string | null;
};

/** บรรทัดรอง: ยี่ห้อ + รุ่น + ขนาดจอ — ถ้าไม่มีเลยค่อยใช้ชื่อที่ IT ตั้ง */
export function loanDeviceSublabel(a: LoanDeviceSublabelInput): string {
  return [a.brand, a.series, a.screenSize].filter(Boolean).join(" ") || a.deviceName || "";
}
