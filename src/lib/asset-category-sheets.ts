/**
 * ชื่อชีตต่อหมวดอุปกรณ์ ใช้ร่วมกันทั้ง export/import bulk workbook — ตรงกับคอลัมน์ "Sheet Name"
 * ใน CLAUDE.md (มาจากไฟล์ Excel ต้นฉบับ "FM-IT-18 ทะเบียนอุปกรณ์สารสนเทศ") ไม่ใช้ nameEn ของ
 * AssetCategory เพราะสะกดไม่ตรงกับชื่อชีตต้นฉบับ (เช่น "KEYBOARD_MOUSE" vs "KEYBOARD, MOUSE")
 */
export const CATEGORY_SHEET_NAMES: Record<string, string> = {
  "01": "01-COMPUTER",
  "02": "02-MONITOR",
  "03": "03-KEYBOARD, MOUSE",
  "04": "04-ACCESSIORIES",
  "05": "05-UPS",
  "06": "06-PHONE",
  "07": "07-TABLET",
  "08": "08-TV",
  "09": "09-MOBILE PHONE",
  "10": "10-ACCESS CONTROL",
  "11": "11-ACCESS POINT",
  "12": "12-CCTV",
  "13": "13-NETWORK ITEM",
  "14": "14-PRINTER",
  "15": "15-SOFTWARE",
};

/** [รหัสหมวด, ชื่อชีต] เรียง 01 → 15 — ใช้ตัวนี้เมื่อลำดับมีผล (ชีตในไฟล์, รายการให้เลือก)
 *  ห้ามวน Object.entries(CATEGORY_SHEET_NAMES) ตรง ๆ: JS เอา key ที่เป็นเลขจำนวนเต็ม ("10"–"15") ขึ้นก่อน
 *  "01"–"09" เสมอ ไฟล์ส่งออกเคยได้ชีต 10–15 อยู่หน้าสุดเพราะเหตุนี้ */
export const CATEGORY_SHEET_LIST: [string, string][] = Object.entries(CATEGORY_SHEET_NAMES).sort(([a], [b]) => a.localeCompare(b));

export const EMPLOYEE_SHEET_NAME = "พนักงาน";

const CODE_BY_SHEET_NAME = new Map(Object.entries(CATEGORY_SHEET_NAMES).map(([code, name]) => [name, code]));

/** ชื่อชีต → รหัสหมวด (undefined = ไม่รู้จัก/ไม่ใช่ชีตหมวดอุปกรณ์) */
export function categoryCodeFromSheetName(sheetName: string): string | undefined {
  return CODE_BY_SHEET_NAME.get(sheetName);
}
