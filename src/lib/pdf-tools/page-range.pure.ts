/**
 * ช่วงหน้าที่ผู้ใช้พิมพ์ เช่น "3-5,8" ↔ เลขหน้า (เริ่ม 1) — ใช้ในหน้าแยก/ดึงหน้า และ PDF เป็นรูป
 * ข้อความผิดบอกทั้งสาเหตุและวิธีแก้ (DESIGN.md §7: error ใต้ช่อง)
 */
export type PageRangeResult = { ok: true; pages: number[] } | { ok: false; error: string };

export function parsePageRange(text: string, total: number): PageRangeResult {
  const parts = text.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return { ok: false, error: "ใส่เลขหน้า เช่น 1-3,5" };
  const out = new Set<number>();
  for (const p of parts) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(p);
    if (!m) return { ok: false, error: `อ่าน "${p}" ไม่ออก — ใช้ตัวเลข ขีด (-) และจุลภาค (,) เท่านั้น` };
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < 1) return { ok: false, error: "เลขหน้าเริ่มที่ 1" };
    if (a > b) return { ok: false, error: `ช่วง ${p} กลับด้าน — ใส่เลขน้อยก่อน เช่น ${b}-${a}` };
    if (b > total) return { ok: false, error: `ไฟล์นี้มี ${total} หน้า แต่ช่วง ${p} ไปถึงหน้า ${b}` };
    for (let i = a; i <= b; i++) out.add(i);
  }
  return { ok: true, pages: [...out].sort((x, y) => x - y) };
}

/** [1,2,3,5] → "1-3,5" (ใช้ตอนผู้ใช้แตะเลือกหน้าแล้วเขียนกลับลงช่อง) */
export function compressPageList(pages: readonly number[]): string {
  const nums = [...new Set(pages)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (nums[j + 1] === nums[j] + 1) j++;
    out.push(j > i ? `${nums[i]}-${nums[j]}` : `${nums[i]}`);
    i = j;
  }
  return out.join(",");
}
