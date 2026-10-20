/**
 * map แบบ async ที่รันพร้อมกันไม่เกิน `limit` ตัว — ผลลัพธ์เรียงตามลำดับของ input เหมือน Promise.all(items.map(fn))
 *
 * ใช้กับงานที่ยิง query หลายสิบชุดพร้อมกัน (เช่น กฎตรวจสุขภาพข้อมูล 31 ข้อ) — Promise.all ตรง ๆ แย่ง connection
 * ของ Supabase session pool (15 ช่อง ใช้ร่วมกับ production ทั้งระบบ) จนคำขออื่นต้องรอคิว
 * fn ควรจัดการ error เอง — ถ้า fn reject ตัวไหน ผลรวมจะ reject เหมือน Promise.all
 */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  const n = Math.max(1, Math.min(Math.floor(limit) || 1, items.length));
  await Promise.all(Array.from({ length: n }, worker));
  return out;
}
