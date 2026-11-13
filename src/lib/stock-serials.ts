/**
 * S/N รายชิ้นตอนจ่ายของออกจากคลังแบบ "ของสิ้นเปลือง" และ "ส่งมอบให้ลูกค้า" (StockTransaction.serialNos)
 * ไม่บังคับกรอก — แต่ที่กรอกมาต้องไม่ซ้ำกันในรายการเดียว และไม่เกินจำนวนที่จ่าย
 * ใช้ร่วมกันทั้งฝั่งฟอร์ม (ขึ้น error ใต้ช่อง) และฝั่ง server action (guard) — แบบ docs/mockups/issue-serial-a.html
 * วิธี "จ่ายให้พนักงาน" ไม่ใช้ไฟล์นี้ — S/N ไปอยู่ที่ Asset.serialNo ของเครื่องที่สร้าง (issue-asset-extras.tsx)
 */

/** ความยาวสูงสุดต่อ S/N — เท่ากับ Asset.serialNo (VarChar(100)) */
export const SERIAL_MAX_LEN = 100;

const key = (s: string) => s.trim().toUpperCase();

/** ตำแหน่งของช่องที่ S/N ซ้ำกับช่องอื่น (เทียบแบบไม่สนตัวพิมพ์เล็กใหญ่ ไม่นับช่องว่าง) */
export function duplicateSerialIndexes(list: readonly string[]): Set<number> {
  const seen = new Map<string, number[]>();
  list.forEach((s, i) => {
    const k = key(s);
    if (!k) return;
    seen.set(k, [...(seen.get(k) ?? []), i]);
  });
  const out = new Set<number>();
  for (const idx of seen.values()) if (idx.length > 1) idx.forEach((i) => out.add(i));
  return out;
}

/** ให้รายการช่อง S/N มีเท่าจำนวนที่จ่ายพอดี — เพิ่มช่องว่างหรือตัดท้ายทิ้ง */
export function resizeSerials(list: readonly string[], count: number): string[] {
  const n = Math.max(0, Math.floor(count) || 0);
  return Array.from({ length: n }, (_, i) => list[i] ?? "");
}

/** วางข้อความหลายบรรทัดลงช่องที่ start — แยกบรรทัด/แท็บ/จุลภาค ลงทีละช่อง ไม่ล้นจำนวนช่อง */
export function pasteSerials(list: readonly string[], start: number, text: string): string[] {
  const parts = text.split(/[\r\n\t,;]+/).map((s) => s.trim()).filter(Boolean);
  const next = [...list];
  parts.forEach((p, k) => { if (start + k < next.length) next[start + k] = p; });
  return next;
}

/** ตรวจและทำความสะอาดก่อนบันทึก — คืน S/N ที่กรอกจริง (ตัดช่องว่างทิ้ง) หรือข้อความผิดพลาด */
export function normalizeIssueSerials(
  raw: readonly (string | null | undefined)[] | null | undefined,
  quantity: number,
): { ok: true; serials: string[] } | { ok: false; error: string } {
  const serials = (raw ?? []).map((s) => (s ?? "").trim()).filter(Boolean);
  if (serials.length > quantity) return { ok: false, error: `S/N มี ${serials.length} รายการ เกินจำนวนที่จ่าย (${quantity})` };
  const long = serials.find((s) => s.length > SERIAL_MAX_LEN);
  if (long) return { ok: false, error: `S/N ยาวเกิน ${SERIAL_MAX_LEN} ตัวอักษร: ${long.slice(0, 20)}…` };
  const dup = duplicateSerialIndexes(serials);
  if (dup.size > 0) return { ok: false, error: `S/N ซ้ำกันในรายการนี้: ${serials[[...dup][0]]}` };
  return { ok: true, serials };
}
