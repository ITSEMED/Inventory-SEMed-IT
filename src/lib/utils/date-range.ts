/** เทียบ value อยู่ในช่วง [from, to] ไหม (รวมปลายทั้งสองข้าง) — เทียบด้วย string YYYY-MM-DD เลี่ยงปัญหา timezone ทั้งหมด */
export function inDateRange(value: Date | string | null | undefined, from: string, to: string): boolean {
  if (!from && !to) return true;
  if (value == null) return false;
  const d = typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}
