/** แปลง searchParams → ช่วงวันของรายงาน (วันนี้/สัปดาห์/เดือน/ปี/กำหนดเอง)
 *  ⚠️ ทุกจุดต้องคำนวณตามปฏิทิน "เวลาไทย" ไม่ใช่เวลา runtime — Vercel รันเป็น UTC เสมอ
 *  ถ้าใช้ getFullYear/getMonth/getDate ตรง ๆ ช่วง 00:00-07:00 น. เวลาไทยจะยังนับเป็นวันก่อนหน้า
 *  (เซิร์ฟเวอร์ยังอยู่ UTC ของเมื่อวาน) ทำให้ today/week/month/fiscal และป้ายช่วงข้อมูลเพี้ยนไป 1 วัน
 *  และปีงบประมาณ (พลิกวันที่ 1 ต.ค.) พลิกช้าไป 7 ชม. — ดู TH_TIME_ZONE ใน src/lib/utils.ts */
export type ReportRange = { from: Date; to: Date; label: string; period: string };

const TH_OFFSET_MS = 7 * 60 * 60 * 1000;
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** ส่วนประกอบวันที่ตามปฏิทินไทย (ไม่ใช่ตาม local getters ของ runtime) */
function thaiParts(d: Date): { y: number; m: number; day: number; dow: number } {
  const thai = new Date(d.getTime() + TH_OFFSET_MS);
  return { y: thai.getUTCFullYear(), m: thai.getUTCMonth(), day: thai.getUTCDate(), dow: thai.getUTCDay() };
}

/** (ปี, เดือน 0-based, วัน) ตามปฏิทินไทย → instant UTC ที่ตรงกับ 00:00:00.000 น. เวลาไทยของวันนั้น */
function startOfDayTh(y: number, m: number, day: number): Date {
  return new Date(Date.UTC(y, m, day, 0, 0, 0, 0) - TH_OFFSET_MS);
}
/** เช่นเดียวกันแต่เป็น 23:59:59.999 น. เวลาไทย */
function endOfDayTh(y: number, m: number, day: number): Date {
  return new Date(Date.UTC(y, m, day, 23, 59, 59, 999) - TH_OFFSET_MS);
}

/** parse "YYYY-MM-DD" จาก <input type=date> ตรง ๆ — เลี่ยง `new Date(str)` ที่จะเจือปนเขตเวลาของ runtime */
function parseISODateParts(s: string): { y: number; m: number; day: number } {
  const [y, m, day] = s.split("-").map(Number);
  return { y, m: m - 1, day };
}

function fmt(d: Date): string {
  const { y, m, day } = thaiParts(d);
  return `${day} ${TH_MONTHS[m]} ${y + 543}`;
}

export function resolveRange(sp: { period?: string; from?: string; to?: string }, now: Date = new Date()): ReportRange {
  const period = sp.period ?? "month";
  const { y: nowY, m: nowM, day: nowDay, dow } = thaiParts(now);
  const todayEnd = endOfDayTh(nowY, nowM, nowDay);

  let from: Date, to: Date;
  switch (period) {
    case "today":
      from = startOfDayTh(nowY, nowM, nowDay); to = todayEnd; break;
    case "week": {
      const mondayOffset = (dow + 6) % 7; // จันทร์ = 0
      from = startOfDayTh(nowY, nowM, nowDay - mondayOffset);
      to = todayEnd; break;
    }
    case "year":
      from = startOfDayTh(nowY, 0, 1); to = todayEnd; break;
    case "quarter": {
      const qStart = Math.floor(nowM / 3) * 3;
      from = startOfDayTh(nowY, qStart, 1); to = todayEnd; break;
    }
    case "fiscal": {
      // ปีงบประมาณไทย: 1 ต.ค. – 30 ก.ย. (เริ่มเดือน index 9)
      const fyStartYear = nowM >= 9 ? nowY : nowY - 1;
      from = startOfDayTh(fyStartYear, 9, 1); to = todayEnd; break;
    }
    case "custom": {
      const f = sp.from ? parseISODateParts(sp.from) : { y: nowY, m: nowM, day: 1 };
      const t = sp.to ? parseISODateParts(sp.to) : { y: nowY, m: nowM, day: nowDay };
      let fromCandidate = startOfDayTh(f.y, f.m, f.day);
      let toCandidate = endOfDayTh(t.y, t.m, t.day);
      // ช่วงกลับด้าน (จากทีหลังถึง) เดิมไม่เช็คเลย — ปล่อยผ่านตรงๆ ทำให้ query ไม่เจอข้อมูลเลย
      // ดูเหมือน "ไม่มีข้อมูลในช่วงนี้" ทั้งที่จริงคือกรอกกลับด้าน จึงสลับให้ถูกแทนที่จะรายงานผลเพี้ยนเงียบๆ
      if (fromCandidate > toCandidate) [fromCandidate, toCandidate] = [toCandidate, fromCandidate];
      from = fromCandidate; to = toCandidate; break;
    }
    case "month":
    default:
      from = startOfDayTh(nowY, nowM, 1); to = todayEnd; break;
  }

  const fromP = thaiParts(from), toP = thaiParts(to);
  const sameDay = fromP.y === toP.y && fromP.m === toP.m && fromP.day === toP.day;
  const label = sameDay ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
  return { from, to, label, period };
}

export const PERIOD_LABEL: Record<string, string> = {
  today: "วันนี้", week: "สัปดาห์นี้", month: "เดือนนี้", quarter: "ไตรมาสนี้", year: "ปีนี้", fiscal: "ปีงบประมาณ", custom: "กำหนดเอง",
};
