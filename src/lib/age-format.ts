/**
 * อายุการใช้งานอุปกรณ์แบบ "ปี เดือน วัน" — อ่านง่ายกว่าทศนิยม
 *
 * เดิมโชว์ `ageYears.toFixed(1)` ได้ "1.6 ปี" ซึ่งบอกไม่ได้ว่ากี่เดือนกี่วัน
 * ที่นี่นับตามปฏิทินจริง (ไม่ใช่หาร 365.25) เดือนกุมภาฯ/ปีอธิกสุรทินจึงไม่เพี้ยน
 *
 * ใช้ค่าตาม UTC ทั้งคู่ เพราะคอลัมน์ `dateAdded` เป็น @db.Date = เที่ยงคืน UTC
 * ถ้าเอา local มาผสมจะคลาดได้ 1 วันในโซน UTC+7
 */
export type AgeParts = { years: number; months: number; days: number };

/** บวกเดือนแบบหนีบวันสิ้นเดือน — 31 ม.ค. + 1 เดือน = 28 ก.พ. (ไม่ล้นไป 3 มี.ค.) */
function addMonthsClamped(d: Date, n: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay)));
}

export function ageParts(dateAdded: Date | string, now: Date | number = Date.now()): AgeParts | null {
  const from = new Date(dateAdded);
  const to = new Date(now);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) return null;

  let years = to.getUTCFullYear() - from.getUTCFullYear();
  let months = to.getUTCMonth() - from.getUTCMonth();
  // ยังไม่ถึงวันครบรอบเดือน → เดือนล่าสุดยังไม่นับ
  if (to.getUTCDate() < from.getUTCDate()) months--;
  if (months < 0) { years--; months += 12; }

  // เลื่อนวันตั้งต้นไปตามปี+เดือนที่นับได้แล้ว ที่เหลือคือจำนวนวันเศษ
  // (คิดจากวันจริงแทนการยืมวันจากเดือนก่อน ซึ่งพังเมื่อวันต่างกันมาก เช่น 31 ม.ค. → 1 มี.ค.)
  const anchor = addMonthsClamped(from, years * 12 + months);
  const days = Math.floor((Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()) - anchor.getTime()) / 86400000);

  return { years, months, days };
}

/**
 * ข้อความอายุใช้งาน — ตัดหน่วยที่เป็น 0 ออกให้อ่านสั้น
 *   2 ปี 3 เดือน 15 วัน · 3 เดือน 15 วัน · 15 วัน · วันนี้
 * คืน null ถ้าไม่มีวันที่ / วันที่อยู่ในอนาคต (ยังไม่เริ่มนับอายุ)
 */
export function formatAge(dateAdded: Date | string | null | undefined, now: Date | number = Date.now()): string | null {
  if (!dateAdded) return null;
  const from = new Date(dateAdded);
  const to = new Date(now);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) return null;
  if (from.getTime() > to.getTime()) return null; // วันที่ได้มาเป็นอนาคต — ไม่มีอายุให้นับ

  const p = ageParts(from, to);
  if (!p) return null;
  const out: string[] = [];
  if (p.years > 0) out.push(`${p.years} ปี`);
  if (p.months > 0) out.push(`${p.months} เดือน`);
  if (p.days > 0) out.push(`${p.days} วัน`);
  return out.length ? out.join(" ") : "วันนี้";
}
