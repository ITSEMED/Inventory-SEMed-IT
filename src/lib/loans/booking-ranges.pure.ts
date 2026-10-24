// คิวจองของเครื่องที่เปิดให้ยืม — ใช้ในฟอร์มขอยืมสาธารณะ (/loan-request) ให้ผู้ยืมเห็นวันที่จองแล้วก่อนกดส่ง
// แบบ: docs/mockups/loan-booking-calendar-nx-minimal.html แบบ A (ผู้ใช้เลือก 2569-10-24)
// ทุกค่าเป็นข้อความ yyyy-mm-dd และคิดวันด้วย UTC ล้วน — ไม่ขึ้นกับเขตเวลาของเครื่องที่รัน (Vercel = UTC, เบราว์เซอร์ = ไทย)
// ช่วงวันรวมขอบเขตทั้งสองด้าน ตรงกับ rangesOverlap() ใน lib/utils/loan-overlap.ts ที่ server ใช้กันจองซ้อนตอนบันทึก

/** ช่วงที่เครื่องถูกจอง (รวมวันแรกและวันสุดท้าย) — ไม่มีชื่อผู้ยืมหรือเหตุผล เพราะส่งลงหน้าที่ไม่ต้องล็อกอิน */
export type BookingRange = { from: string; to: string };

const DAY = 86_400_000;
const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function ms(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}
function iso(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}
export function addDaysISO(day: string, n: number): string {
  return iso(ms(day) + n * DAY);
}

/**
 * คิวที่ยังไม่จบ (วันสุดท้าย ≥ วันนี้) เรียงตามวันเริ่ม และรวมช่วงที่ซ้อนหรือต่อกันเป็นช่วงเดียว
 * รับ Date ของคอลัมน์ @db.Date (เที่ยงคืน UTC) — toISOString ให้วันที่ถูกต้องเสมอ
 */
export function upcomingBookings(loans: readonly { startDate: Date; endDate: Date }[], todayISO: string): BookingRange[] {
  const rows = loans
    .map((l) => ({ from: l.startDate.toISOString().slice(0, 10), to: l.endDate.toISOString().slice(0, 10) }))
    .filter((r) => r.to >= todayISO)
    .sort((a, b) => a.from.localeCompare(b.from));
  const out: BookingRange[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && r.from <= addDaysISO(last.to, 1)) {
      if (r.to > last.to) last.to = r.to;
    } else {
      out.push({ ...r });
    }
  }
  return out;
}

/** ช่วงที่ซ้อนกับ [start, end] (รวมขอบเขต) */
export function overlapping(ranges: readonly BookingRange[], start: string, end: string): BookingRange[] {
  return ranges.filter((r) => r.from <= end && start <= r.to);
}

/** วันนี้ (yyyy-mm-dd) อยู่ในช่วงใดช่วงหนึ่งไหม */
export function isBookedOn(ranges: readonly BookingRange[], day: string): boolean {
  return ranges.some((r) => r.from <= day && day <= r.to);
}

/** "28–30 ต.ค." · "30 ต.ค.–2 พ.ย." · "18 พ.ย." — ใส่ปี พ.ศ. ท้ายเมื่อไม่ใช่ปีเดียวกับ currentYear (ค.ศ.) */
export function formatRangeTH(r: BookingRange, currentYear: number): string {
  const [fy, fm, fd] = r.from.split("-").map(Number);
  const [ty, tm, td] = r.to.split("-").map(Number);
  const yr = (y: number) => (y === currentYear ? "" : ` ${y + 543}`);
  if (r.from === r.to) return `${fd} ${TH_MONTHS_SHORT[fm - 1]}${yr(fy)}`;
  if (fy === ty && fm === tm) return `${fd}–${td} ${TH_MONTHS_SHORT[tm - 1]}${yr(ty)}`;
  if (fy === ty) return `${fd} ${TH_MONTHS_SHORT[fm - 1]}–${td} ${TH_MONTHS_SHORT[tm - 1]}${yr(ty)}`;
  return `${fd} ${TH_MONTHS_SHORT[fm - 1]} ${fy + 543}–${td} ${TH_MONTHS_SHORT[tm - 1]} ${ty + 543}`;
}

/**
 * ทุกอย่างที่ฟอร์มยืมต้องรู้จากคิวของเครื่องที่เลือก — ใช้ทั้งฟอร์มสาธารณะและหน้าต่าง "สร้างรายการยืม" ของเจ้าหน้าที่
 * - booked: วันที่ปิดในปฏิทิน (รวมคิวทุกเครื่องที่เลือก)
 * - endMax: วันที่คืนได้ไกลสุด = วันก่อนคิวถัดไปหลังวันที่จะใช้ (null = ไม่จำกัด) → ลากช่วงคร่อมคิวไม่ได้
 * - clashes: เครื่องที่ช่วง [start, end] ชนคิว (end ว่าง/ก่อน start = เช็กวันเดียว) · suggestion: ช่วงว่างที่เสนอ
 */
export function bookingGuard<T extends { bookings: readonly BookingRange[] }>(picked: readonly T[], start: string, end: string) {
  const booked = picked.flatMap((a) => a.bookings);
  const next = start ? booked.filter((r) => r.from > start).reduce<string | null>((m, r) => (m === null || r.from < m ? r.from : m), null) : null;
  const rangeEnd = end && end >= start ? end : start;
  const clashes = start
    ? picked.flatMap((asset) => {
        const ranges = overlapping(asset.bookings, start, rangeEnd);
        return ranges.length ? [{ asset, ranges }] : [];
      })
    : [];
  const suggestion = clashes.length ? suggestFreeWindow(picked.map((a) => a.bookings), start, rangeEnd) : null;
  return { booked, endMax: next ? addDaysISO(next, -1) : null, clashes, suggestion };
}

/**
 * ช่วงที่ต่ออายุได้ของใบยืม — กำหนดคืนใหม่ต้องหลังกำหนดเดิม ไม่เกิน maxDays และไม่คร่อมคิวของคนอื่นบนเครื่องเดียวกัน
 * others = คิวอื่นของเครื่องนี้ (ไม่รวมใบนี้เอง) · คืน max < min เมื่อมีคิวต่อทันทีจนต่อไม่ได้เลย (blockedBy = คิวนั้น)
 */
export function extensionWindow(currentEnd: string, others: readonly BookingRange[], maxDays: number) {
  const min = addDaysISO(currentEnd, 1);
  const cap = addDaysISO(currentEnd, maxDays);
  const blockedBy = others.filter((r) => r.to >= min && r.from <= cap).sort((a, b) => a.from.localeCompare(b.from))[0] ?? null;
  const max = blockedBy ? addDaysISO(blockedBy.from, -1) : cap;
  return { min, max, blockedBy, canExtend: max >= min };
}

/**
 * ช่วงว่างแรกที่ยาวเท่าช่วงที่ขอ สำหรับทุกเครื่องที่ให้มา — เริ่มหาตั้งแต่วันถัดจากคิวที่ชนวันสุดท้าย
 * ไม่เจอภายใน maxDays วัน (หรือข้อมูลผิดรูป) คืน null
 */
export function suggestFreeWindow(
  rangesPerAsset: readonly (readonly BookingRange[])[], start: string, end: string, maxDays = 180,
): BookingRange | null {
  if (!start || !end || end < start) return null;
  const len = Math.round((ms(end) - ms(start)) / DAY);
  const clashEnd = rangesPerAsset.flatMap((rs) => overlapping(rs, start, end)).reduce<string | null>((m, r) => (m === null || r.to > m ? r.to : m), null);
  if (!clashEnd) return null;
  let s = addDaysISO(clashEnd, 1);
  for (let i = 0; i < maxDays; i++) {
    const e = addDaysISO(s, len);
    const hit = rangesPerAsset.flatMap((rs) => overlapping(rs, s, e));
    if (hit.length === 0) return { from: s, to: e };
    s = addDaysISO(hit.reduce((m, r) => (r.to > m ? r.to : m), hit[0].to), 1);
  }
  return null;
}
