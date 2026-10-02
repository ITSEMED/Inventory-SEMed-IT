/**
 * แปลงข้อความจากช่องกรอกตัวเลขของเครื่องมือเปรียบเทียบราคา — pure ไม่มี IO
 * ช่องเงิน/จำนวนเป็น text (inputMode="decimal") ไม่ใช่ type="number": ผู้ใช้วางตัวเลขมีลูกน้ำจาก Excel/ใบเสนอราคาได้ ("1,234.50")
 * และ type="number" กลืนค่าที่พิมพ์ผิดทิ้งเงียบ ๆ (ได้ "" แทนที่จะรู้ว่าพิมพ์ผิด)
 */

export type ParsedNumber = { value: number | null; invalid: boolean };

/** ว่าง = ไม่มีค่า (ไม่ผิด) · ไม่ใช่ตัวเลข = invalid · ตัดช่องว่าง/ลูกน้ำคั่นหลักพัน */
export function parseDecimalInput(raw: string | null | undefined): ParsedNumber {
  const s = (raw ?? "").replace(/[,\s]/g, "");
  if (s === "") return { value: null, invalid: false };
  if (!/^-?\d*\.?\d+$/.test(s) && !/^-?\d+\.$/.test(s)) return { value: null, invalid: true };
  const n = Number(s);
  return Number.isFinite(n) ? { value: n, invalid: false } : { value: null, invalid: true };
}

/** จำนวนเต็ม (วัน/เดือน/คะแนน) — "7.5" ถือว่าผิด */
export function parseIntInput(raw: string | null | undefined): ParsedNumber {
  const p = parseDecimalInput(raw);
  if (p.invalid || p.value == null) return p;
  return Number.isInteger(p.value) ? p : { value: null, invalid: true };
}

/** ค่าตัวเลข → ข้อความใส่ช่องกรอก (ไม่ใส่ลูกน้ำ ให้แก้ต่อได้ง่าย) · null = ช่องว่าง */
export function numberToInput(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  return String(n);
}
