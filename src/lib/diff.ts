/**
 * เปรียบเทียบค่าก่อน/หลัง รายฟิลด์ → สตริงสรุปการเปลี่ยนแปลง (สำหรับ audit log)
 * แยกเป็นโมดูลบริสุทธิ์ (ไม่มี server-only) เพื่อให้ทดสอบได้
 */

/** แปลงค่าให้อ่านง่าย (null/ว่าง → "—", วันที่ → yyyy-mm-dd, bool → มี/ไม่มี) */
export function fmtVal(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "boolean") return v ? "มี" : "ไม่มี";
  const s = String(v);
  return s.length > 40 ? s.slice(0, 40) + "…" : s;
}

/** ค่าปกติสำหรับเทียบว่าเปลี่ยนจริงไหม (null/undefined/"" ถือว่าเท่ากัน) */
export function normVal(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}

/**
 * `labels` = คีย์ฟิลด์ → ป้ายภาษาไทย; ข้ามฟิลด์ที่ `after[key] === undefined` (ไม่ได้แก้)
 * และฟิลด์ที่ค่าไม่เปลี่ยน. คืน "" ถ้าไม่มีอะไรเปลี่ยน
 */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  labels: Record<string, string>,
): string {
  const parts: string[] = [];
  for (const key of Object.keys(labels)) {
    const a = after[key];
    if (a === undefined) continue; // ไม่ได้ส่งค่ามาแก้
    const b = before[key];
    if (normVal(a) === normVal(b)) continue; // ไม่เปลี่ยน
    parts.push(`${labels[key]}: ${fmtVal(b)}→${fmtVal(a)}`);
  }
  return parts.join(" · ");
}
