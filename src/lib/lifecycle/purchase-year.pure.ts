/** ช่อง "ปีที่ซื้อ (พ.ศ.)" — แปลงข้อความที่คนพิมพ์เป็นปี ค.ศ. สำหรับ Asset.purchaseYear
 *  ปีที่เก่าที่สุด 2533 (ค.ศ. 1990) ตรงกับเส้นแบ่งวันที่จริงที่อื่นในระบบ — อุปกรณ์ไอทีไม่เก่ากว่านั้น */
const MIN_BE = 2533;
const BE_OFFSET = 543;

export function parsePurchaseYearBE(
  input: string,
  todayISO: string,
): { ok: true; yearCE: number | null } | { ok: false; error: string } {
  const t = input.trim();
  if (!t) return { ok: true, yearCE: null };
  if (!/^\d{4}$/.test(t)) return { ok: false, error: "ปีที่ซื้อต้องเป็นตัวเลข 4 หลัก (พ.ศ.)" };
  const be = Number(t);
  const nowBE = Number(todayISO.slice(0, 4)) + BE_OFFSET;
  // คนพิมพ์ ค.ศ. (1990–2100) — ถ้าปล่อยผ่านจะกลายเป็นปี ค.ศ. 1400 กว่า
  if (be >= 1990 && be <= 2100) return { ok: false, error: "กรอกเป็นปี พ.ศ. เช่น 2565" };
  if (be > nowBE) return { ok: false, error: `ปีที่ซื้อยังไม่ถึง (ปีนี้คือ ${nowBE})` };
  if (be < MIN_BE) return { ok: false, error: `ปีที่ซื้อต้องอยู่ระหว่าง ${MIN_BE}–${nowBE}` };
  return { ok: true, yearCE: be - BE_OFFSET };
}
