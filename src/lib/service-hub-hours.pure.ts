import { type BusinessHoursConfig, formatHhMm, minutesPerDay, nextBusinessStart } from "./business-hours";

/**
 * กล่อง "เวลาทำการของฝ่าย IT" บนหน้ารับเรื่องสาธารณะ (/service)
 * ใช้ค่าตั้งชุดเดียวกับนาฬิกา SLA (business-hours.ts + วันหยุดองค์กร) — ห้ามเขียนเวลา/วันหยุดซ้ำที่นี่
 * คืน null เมื่อค่าตั้งใช้การไม่ได้ (ไม่มีวันทำงาน / เวลาปิดก่อนเปิด) หน้าจอจะไม่แสดงกล่องนี้
 */
export type ServiceHubHours = {
  state: "open" | "break" | "closed";
  /** ข้อความสถานะ (มีจุดสีกำกับที่หน้าจอ) */
  statusText: string;
  /** วันและเวลาทำการตามค่าตั้ง เช่น "จันทร์–เสาร์ 09:00–17:00 น. พัก 12:00–13:00 น." */
  scheduleText: string;
  /** บรรทัดเสริม: ส่งได้เลย / เริ่มดำเนินการเมื่อไร — null เมื่ออยู่ในเวลาทำการ */
  noteText: string | null;
};

const TH_OFFSET_MS = 7 * 60 * 60 * 1000; // เขตเวลาไทยคงที่ ไม่มี DST (แบบเดียวกับ business-hours.ts)
const DAY_NAMES = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

function thParts(d: Date) {
  const th = new Date(d.getTime() + TH_OFFSET_MS);
  return {
    key: `${th.getUTCFullYear()}-${th.getUTCMonth()}-${th.getUTCDate()}`,
    dow: th.getUTCDay(),
    date: th.getUTCDate(),
    month: th.getUTCMonth(),
    minute: th.getUTCHours() * 60 + th.getUTCMinutes(),
  };
}

/** "จันทร์–เสาร์" เมื่อวันทำงานเรียงติดกัน ไม่งั้นไล่ชื่อทีละวัน */
function workdaysText(workdays: readonly number[]): string {
  const days = [...new Set(workdays)].sort((a, b) => a - b);
  if (days.length === 7) return "ทุกวัน";
  const contiguous = days.length >= 3 && days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  if (contiguous) return `${DAY_NAMES[days[0]]}–${DAY_NAMES[days[days.length - 1]]}`;
  return days.map((d) => DAY_NAMES[d]).join(" ");
}

export function serviceHubHours(now: Date, cfg: BusinessHoursConfig): ServiceHubHours | null {
  if (cfg.workdays.length === 0 || minutesPerDay(cfg) <= 0) return null;

  const brkStart = cfg.breakStartMinute;
  const brkEnd = cfg.breakEndMinute;
  const hasBreak = brkStart != null && brkEnd != null && brkEnd > brkStart && brkStart >= cfg.startMinute && brkEnd <= cfg.endMinute;
  const scheduleText =
    `${workdaysText(cfg.workdays)} ${formatHhMm(cfg.startMinute)}–${formatHhMm(cfg.endMinute)} น.` +
    (hasBreak ? ` พัก ${formatHhMm(brkStart)}–${formatHhMm(brkEnd)} น.` : "");

  const next = nextBusinessStart(now, cfg);
  if (next.getTime() === now.getTime()) {
    return { state: "open", statusText: "ฝ่าย IT อยู่ในเวลาทำการ", scheduleText, noteText: null };
  }

  const n = thParts(now);
  const x = thParts(next);
  const sameDay = n.key === x.key;
  // นาฬิกาเริ่มเดินอีกครั้งในวันเดียวกัน ตรงเวลาพักเสร็จ และตอนนี้เลยเวลาเปิดมาแล้ว = อยู่ในช่วงพัก
  if (sameDay && hasBreak && x.minute === brkEnd && n.minute >= cfg.startMinute) {
    return {
      state: "break",
      statusText: `ฝ่าย IT พักอยู่ กลับมา ${formatHhMm(brkEnd)} น.`,
      scheduleText,
      noteText: "ส่งเรื่องได้เลย ไม่ต้องรอ",
    };
  }

  const when = sameDay
    ? `วันนี้ เวลา ${formatHhMm(x.minute)} น.`
    : `วัน${DAY_NAMES[x.dow]}ที่ ${x.date} ${MONTHS_SHORT[x.month]} เวลา ${formatHhMm(x.minute)} น.`;
  return {
    state: "closed",
    statusText: "ตอนนี้นอกเวลาทำการ",
    scheduleText,
    noteText: `ส่งเรื่องได้ตลอด ฝ่าย IT เริ่มดำเนินการ${when}`,
  };
}
