import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * โซนเวลาไทย — **ต้องระบุทุกครั้งที่ format วันที่/เวลา ห้ามพึ่งโซนของเครื่องที่รันอยู่**
 *
 * Vercel รัน serverless เป็น UTC ส่วนเบราว์เซอร์ผู้ใช้เป็น UTC+7 ถ้าไม่ระบุโซน:
 *   1. เนื้อหาที่ render ฝั่ง server จะโชว์เวลาผิดไป 7 ชั่วโมง (16:30 แทนที่จะเป็น 23:30)
 *      และถ้าเป็นช่วงหลังเที่ยงคืนเวลาไทย "วันที่" ก็เลื่อนไปทั้งวัน
 *   2. ข้อความที่ server กับ client ไม่ตรงกัน = hydration mismatch (React error #418)
 *      เจอจริงจากสวีป prod 11 หน้า (ส.ค. 2569) — dev ไม่เจอเพราะเครื่อง dev อยู่โซนไทยอยู่แล้ว
 */
export const TH_TIME_ZONE = "Asia/Bangkok";

/**
 * "วันนี้" ตามเวลาไทย ในรูป yyyy-mm-dd — ใช้เป็นค่าเริ่มต้นของช่องวันที่ทุกจุด
 *
 * ห้ามใช้ `new Date().toISOString().slice(0, 10)` แทน: นั่นคือวันที่ตาม **UTC**
 *   - บนเบราว์เซอร์ผู้ใช้ (UTC+7) ช่วงเที่ยงคืน–07:00 น. จะได้วันที่ย้อนหลังไป 1 วัน
 *   - บน Vercel (รัน UTC ดู memory `vercel-utc-timezone`) ช่วง 17:00–24:00 น. เวลาไทยจะได้วันก่อนหน้า
 * en-CA คือ locale ที่ให้รูปแบบ yyyy-mm-dd ตรงกับที่ DatePicker/parseDateInput รับพอดี
 */
export function todayISOInThailand(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: TH_TIME_ZONE });
}

/**
 * "วันนี้" ตามเวลาไทย เป็น Date ที่ชี้เที่ยงคืน UTC ของวันนั้น — รูปเดียวกับที่คอลัมน์ `@db.Date` เก็บและอ่านกลับมา
 *
 * ใช้ทุกครั้งที่ฝั่ง server ต้องการ "วันนี้" เพื่อ (1) เขียนลงคอลัมน์วันที่ หรือ (2) เทียบกับคอลัมน์วันที่ (เลยกำหนด/ใกล้หมดอายุ)
 * ห้ามใช้ `new Date()` ตรง ๆ หรือ `setHours(0, 0, 0, 0)`: Vercel รัน UTC ช่วง 00:00–06:59 น. เวลาไทยจะได้วันที่ของเมื่อวาน
 * (เจอจริง 2569-10-07: ปลดระวางเครื่องตอน 00:11 น. แล้วรายการขึ้นเป็นวันที่ 6)
 * ค่าเวลาจริง (createdAt ฯลฯ) ยังใช้ `new Date()` ตามเดิม — ฟังก์ชันนี้มีไว้สำหรับ "วันที่" เท่านั้น
 */
export function thTodayDate(now: Date = new Date()): Date {
  return new Date(`${todayISOInThailand(now)}T00:00:00.000Z`);
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: TH_TIME_ZONE,
  });
}

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleString("th-TH", {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
    timeZone: TH_TIME_ZONE,
  });
}

/** เฉพาะเวลา (นาฬิกา) — ใช้คู่กับ formatDate ตอนที่วันที่กับเวลาอยู่คนละบรรทัด */
export function formatTime(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
}

export function formatCurrency(amount: number | null | undefined): string {
  if (amount == null) return "-";
  return new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    minimumFractionDigits: 0,
  }).format(amount);
}

/** ชื่อจริง-นามสกุล ต่อด้วยชื่อเล่นในวงเล็บ — ใช้ทุกจุดที่โชว์ชื่อพนักงานให้คนอ่าน (dropdown/ผู้ใช้งานอุปกรณ์)
 *  ไม่ใช้กับเอกสารทางการ (ใบส่งมอบ/RMA/export) ที่ควรมีแค่ชื่อจริงตามหลักฐาน */
export function employeeDisplayName(fullName: string, nickname?: string | null): string {
  return nickname ? `${fullName} (${nickname})` : fullName;
}

/** อีกกี่วันจะถึงวันที่นั้น (0 = วันนี้ · ติดลบ = เลยมาแล้ว) นับตามปฏิทินไทย */
export function daysUntil(date: Date | string | null | undefined, now: Date = new Date()): number | null {
  if (!date) return null;
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return null;
  // นับเป็นจำนวนวันตามปฏิทินไทยของทั้งสองฝั่ง — ได้ค่าเดียวกันไม่ว่ารันบน server (UTC) หรือเบราว์เซอร์
  return Math.round((thTodayDate(d).getTime() - thTodayDate(now).getTime()) / 86400000);
}

/** ปีงบประมาณไทย (พ.ศ.) — ขึ้นปีใหม่ 1 ต.ค. (เดือน index ≥ 9) */
export function currentFiscalYearBE(now: Date = new Date()): number {
  // เดือนและปีตามเวลาไทย ไม่ใช่ของเครื่องที่รัน (Vercel เป็น UTC — เช้ามืดวันที่ 1 ต.ค. ยังได้ปีงบเก่า)
  const [y, m] = todayISOInThailand(now).split("-").map(Number);
  return (m >= 10 ? y + 1 : y) + 543;
}

/**
 * ปีที่เก่าที่สุดที่ยอมรับว่าเป็นวันที่จริง — เก่ากว่านี้ถือว่ากรอกผิด ไม่ใช่ข้อมูล
 *
 * เคสจริงที่เจอ: มีคนพิมพ์ "2024" (ตั้งใจหมายถึงปี) ลงช่องวันที่ใน Excel → Excel ตีความเป็น
 * เลขลำดับวันของมันเอง (serial 2024) กลายเป็น 16 ก.ค. 1905 แล้วหน้าจอโชว์อายุใช้งาน 121 ปี
 * อุปกรณ์ไอทีไม่มีทางเก่ากว่าปี 1990 อยู่แล้ว ใช้เป็นเส้นแบ่งได้ปลอดภัย
 */
export const MIN_PLAUSIBLE_YEAR = 1990;

/**
 * แปลง input วันที่จากผู้ใช้ → Date (UTC midnight) ที่เป็น ค.ศ. เสมอ
 * - รับ 'yyyy-mm-dd' (native date input / DatePicker) หรือ Date
 * - ถ้าปีที่ได้ ≥ 2400 (ผู้ใช้/ไฟล์ import ใส่ พ.ศ. มา) → ลบ 543
 * - ประกอบด้วย Date.UTC เพื่อกัน timezone เลื่อนวัน (คอลัมน์เป็น @db.Date)
 * - คืน null ถ้า input ว่าง/parse ไม่ได้/ปีเก่าเกินจริง (ไม่ throw)
 */
export function parseDateInput(v: string | Date | null | undefined): Date | null {
  if (v == null || v === "") return null;
  let y: number, m: number, d: number;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    y = v.getUTCFullYear();
    m = v.getUTCMonth() + 1;
    d = v.getUTCDate();
  } else {
    const s = String(v).trim();
    const iso = s.match(/^(\d{3,4})-(\d{1,2})-(\d{1,2})/);
    if (iso) {
      y = Number(iso[1]);
      m = Number(iso[2]);
      d = Number(iso[3]);
    } else {
      const parsed = new Date(s);
      if (isNaN(parsed.getTime())) return null;
      y = parsed.getFullYear();
      m = parsed.getMonth() + 1;
      d = parsed.getDate();
    }
  }
  if (y >= 2400) y -= 543;
  // ปีเก่าเกินจริง = กรอกผิด (ดู MIN_PLAUSIBLE_YEAR) — คืน null แทนที่จะเก็บวันที่มั่วลงฐาน
  if (y < MIN_PLAUSIBLE_YEAR) return null;
  const out = new Date(Date.UTC(y, m - 1, d));
  return isNaN(out.getTime()) ? null : out;
}
