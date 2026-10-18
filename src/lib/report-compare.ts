import { thaiParts, type ReportRange } from "./report-range";

/**
 * เทียบงวดก่อนของรายงาน PDF — ผู้ใช้ตัดสิน 2569-10-18 ให้ทุกรายงานที่มีช่วงเวลาบอก "ดีขึ้น/แย่ลง เทียบงวดก่อน"
 * แบบ: docs/mockups/report-pdf-exec-full.html · ไฟล์ pure (ไม่แตะฐานข้อมูล) คิดตามปฏิทินไทยเหมือน report-range.ts
 *
 * งวดก่อน = ช่วงก่อนหน้าที่ "ยาวเท่ากัน": เดือนนี้ถึงวันที่ 18 → เดือนก่อนวันที่ 1–18 · ปีนี้ถึง 18 ต.ค. → ปีก่อนถึง 18 ต.ค.
 * (เทียบช่วงเต็มเดือนก่อนกับครึ่งเดือนนี้ = ตัวเลขดูตกทุกครั้ง ผู้บริหารจะเข้าใจผิด)
 */

const TH_OFFSET_MS = 7 * 60 * 60 * 1000;
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const startTh = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - TH_OFFSET_MS);
const endTh = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - TH_OFFSET_MS);
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const fmt = (d: Date) => { const p = thaiParts(d); return `${p.day} ${TH_MONTHS[p.m]} ${p.y + 543}`; };

/** ย้อนวันที่ไป n เดือน (คงวันที่เดิม ถ้าเดือนนั้นสั้นกว่าให้หนีบเป็นวันสุดท้าย เช่น 31 มี.ค. → 28/29 ก.พ.) */
function backMonths(d: Date, n: number, end: boolean): Date {
  const p = thaiParts(d);
  let y = p.y, m = p.m - n;
  while (m < 0) { m += 12; y -= 1; }
  const day = Math.min(p.day, daysIn(y, m));
  return end ? endTh(y, m, day) : startTh(y, m, day);
}

/** คำเรียกงวดก่อนสำหรับข้อความในการ์ด ("จากเดือนก่อน") */
export const PREV_WORD: Record<string, string> = {
  today: "เมื่อวาน", week: "สัปดาห์ก่อน", month: "เดือนก่อน", quarter: "ไตรมาสก่อน", year: "ปีก่อน", fiscal: "ปีงบก่อน", custom: "ช่วงก่อนหน้า",
};

export function previousRange(range: ReportRange): ReportRange & { word: string } {
  const months = range.period === "month" ? 1 : range.period === "quarter" ? 3 : range.period === "year" || range.period === "fiscal" ? 12 : 0;
  let from: Date, to: Date;
  if (months) {
    from = backMonths(range.from, months, false);
    to = backMonths(range.to, months, true);
  } else {
    // วันนี้ / สัปดาห์ / กำหนดเอง: ช่วงก่อนหน้าความยาวเท่ากัน ต่อท้ายพอดี
    const span = range.to.getTime() - range.from.getTime();
    to = new Date(range.from.getTime() - 1);
    from = new Date(to.getTime() - span);
  }
  const fp = thaiParts(from), tp = thaiParts(to);
  const label = fp.y === tp.y && fp.m === tp.m && fp.day === tp.day ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
  return { from, to, label, period: range.period, word: PREV_WORD[range.period] ?? PREV_WORD.custom };
}

/**
 * ข้อความ "เทียบงวดก่อน" ของการ์ดตัวเลข + โทน (good/bad) ตามทิศที่ดีของตัวเลขนั้น
 * higherIsGood: true = มากขึ้นดี (เช่น % ถึงเป้า) · false = มากขึ้นแย่ (ค่าซ่อม จำนวนเสีย) · null = ไม่ตัดสิน (จำนวนเครื่อง)
 * งวดก่อนเป็น 0/ไม่มี แต่งวดนี้มีค่า → "…ยังไม่มีข้อมูล" ไม่คิด % จากศูนย์ (ระบบเพิ่งเริ่มใช้ งวดก่อนว่างจริง)
 */
export function compareDelta(
  cur: number,
  prev: number | null | undefined,
  opts: { word: string; format?: (n: number) => string; higherIsGood?: boolean | null; percentPoints?: boolean },
): { delta: string; deltaTone?: "good" | "bad" } {
  const format = opts.format ?? ((n: number) => n.toLocaleString("en-US"));
  if (prev == null || (prev === 0 && cur !== 0)) return { delta: `${opts.word}ยังไม่มีข้อมูล` };
  const diff = cur - prev;
  if (diff === 0) return { delta: `เท่ากับ${opts.word}` };
  const arrow = diff > 0 ? "▲" : "▼";
  // ค่าที่เป็น % อยู่แล้ว (เช่น % ถึงเป้า) บอกเป็น "จุด" ไม่ใช่ % ของ %
  const rel = opts.percentPoints ? "" : ` (${diff > 0 ? "+" : "−"}${Math.abs(Math.round((diff / prev) * 100))}%)`;
  const amount = opts.percentPoints ? `${format(Math.abs(diff))} จุด` : format(Math.abs(diff));
  const tone = opts.higherIsGood == null ? undefined : (diff > 0) === opts.higherIsGood ? ("good" as const) : ("bad" as const);
  return { delta: `${arrow} ${amount}${rel} จาก${opts.word}`, ...(tone ? { deltaTone: tone } : {}) };
}
