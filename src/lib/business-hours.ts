/**
 * นาฬิกา "เวลาทำการ" — แหล่งเดียวของทั้งระบบ
 *
 * ใช้ร่วมกัน 2 ที่ที่ต้องให้ตัวเลขตรงกันเสมอ:
 *   1. แถบ SLA บนบอร์ด/รายการคำร้อง (row-mapper.ts → sla-bar.tsx)
 *   2. การคำนวณ KPI (src/lib/kpi/compute.ts)
 * ถ้าแยกกันคำนวณเมื่อไร ตัวเลขบนหน้าจอกับบนรายงาน KPI จะไม่ตรงกัน แล้วหาสาเหตุไม่เจอ
 *
 * ทำไมต้องเป็นเวลาทำการ ไม่ใช่ 24 ชม. (ตัดสินใจร่วมกับผู้ใช้ 2569-09-02):
 * SLA ระดับด่วนสูงคือ 4 ชม. — ถ้านาฬิกาเดินตลอด 24 ชม. คำร้องที่แจ้ง 16:30 วันเสาร์จะ "เกิน SLA"
 * ตอนตี 4 วันอาทิตย์ทั้งที่ไม่มีใครอยู่ทำงาน KPI จะตกด้วยเหตุที่ทีมทำอะไรไม่ได้เลย
 *
 * ⚠️ ทุกการคำนวณยึด "ปฏิทินเวลาไทย" ไม่ใช่เวลา runtime — Vercel รันเป็น UTC เสมอ
 * (เหตุผลเดียวกับที่ report-range.ts อธิบายไว้) จึงแปลงเข้า/ออกด้วย TH_OFFSET_MS ที่จุดเดียว
 */

/** เขตเวลาไทยคงที่ตลอดปี ไม่มี DST — บวกตรง ๆ ได้ ไม่ต้องเรียก Intl ในลูปคำนวณ */
const TH_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_MIN = 60_000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type BusinessHoursConfig = {
  /** วันทำงาน 0=อาทิตย์ ... 6=เสาร์ — ค่าเริ่มต้นของ SEMed คือ จันทร์-เสาร์ */
  workdays: readonly number[];
  /** นาทีนับจากเที่ยงคืน (เวลาไทย) เช่น 08:00 = 480 */
  startMinute: number;
  /** นาทีนับจากเที่ยงคืน เช่น 17:00 = 1020 */
  endMinute: number;
  /**
   * วันหยุดองค์กร รูปแบบ "YYYY-MM-DD" (วันที่ตามปฏิทินไทย)
   * ตั้งเองที่ /settings/service-desk — องค์กรนี้เลื่อนวันหยุดเองได้ ไม่ตรงปฏิทินราชการเสมอไป
   * จึง **ห้าม hardcode รายการวันหยุดในโค้ด** ไม่ว่ากรณีใด
   */
  holidays: ReadonlySet<string>;
  /**
   * ช่วงพักตายตัวต่อวัน (เช่น พักเที่ยง) — นาฬิกา SLA/KPI หยุดเดินช่วงนี้เหมือนช่วงนอกเวลาทำการ
   * เพิ่มเข้ามา 2569-09-18 เพราะแผนก IT มีคนเดียวต่อฝ่าย ช่วงพักเที่ยงจึงไม่มีใครรับงานจริง
   * null ทั้งคู่ = ไม่มีช่วงพัก (ค่าเริ่มต้นของไลบรารีนี้ — ค่าจริงตั้งที่ /settings/service-desk ผ่าน AppSetting)
   * ต้องอยู่ในกรอบ [startMinute, endMinute] ไม่งั้นถือเป็นค่าที่ใช้การไม่ได้ (ดู activeBreak ด้านล่าง)
   */
  breakStartMinute: number | null;
  breakEndMinute: number | null;
};

/** ค่าเริ่มต้นตามที่ผู้ใช้ยืนยัน 2569-09-02: จันทร์-เสาร์ 08:00-17:00 (54 ชม./สัปดาห์) — ไม่มีช่วงพักในตัว */
export const DEFAULT_BUSINESS_HOURS: BusinessHoursConfig = {
  workdays: [1, 2, 3, 4, 5, 6],
  startMinute: 8 * 60,
  endMinute: 17 * 60,
  holidays: new Set<string>(),
  breakStartMinute: null,
  breakEndMinute: null,
};

/** ช่วงพักที่ "ใช้ได้จริง" — ตัดให้อยู่ในกรอบเวลาทำการเสมอ คืน null ถ้าไม่ได้ตั้ง/ตั้งผิด (เช่น เริ่ม≥จบ) */
function activeBreak(cfg: BusinessHoursConfig): { lo: number; hi: number } | null {
  const s = cfg.breakStartMinute;
  const e = cfg.breakEndMinute;
  if (s == null || e == null || !(e > s)) return null;
  const lo = Math.max(s, cfg.startMinute);
  const hi = Math.min(e, cfg.endMinute);
  return hi > lo ? { lo, hi } : null;
}

/** นาทีทำการต่อวัน (เท่ากันทุกวันทำงาน, หักช่วงพักออกแล้ว) — export ไว้ให้ตัวคำนวณเพดานหยุดนาฬิกาของ G1 ใช้ (design/pause.ts) */
export function minutesPerDay(cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS): number {
  const total = Math.max(0, cfg.endMinute - cfg.startMinute);
  const brk = activeBreak(cfg);
  return brk ? Math.max(0, total - (brk.hi - brk.lo)) : total;
}

/** ส่วนประกอบวันที่/เวลาตามปฏิทินไทยของ instant หนึ่ง */
function thParts(d: Date): { dayIndex: number; dow: number; minute: number; key: string } {
  const th = new Date(d.getTime() + TH_OFFSET_MS);
  // "วันที่เท่าไรของยุค" นับตามเวลาไทย — ใช้เดินวันทีละวันโดยไม่ต้องแปลงกลับไปกลับมา
  const dayIndex = Math.floor(th.getTime() / MS_PER_DAY);
  const minute =
    th.getUTCHours() * 60 + th.getUTCMinutes() + th.getUTCSeconds() / 60 + th.getUTCMilliseconds() / 60000;
  const key = `${th.getUTCFullYear()}-${String(th.getUTCMonth() + 1).padStart(2, "0")}-${String(
    th.getUTCDate()
  ).padStart(2, "0")}`;
  return { dayIndex, dow: th.getUTCDay(), minute, key };
}

/** instant (UTC) ของ "นาทีที่ N ของวัน dayIndex" ตามเวลาไทย */
function instantOf(dayIndex: number, minute: number): Date {
  return new Date(dayIndex * MS_PER_DAY + minute * MS_PER_MIN - TH_OFFSET_MS);
}

/** วันนั้นเป็นวันทำงานไหม (ดูทั้งวันในสัปดาห์และวันหยุดองค์กร) */
function isWorkday(dayIndex: number, cfg: BusinessHoursConfig): boolean {
  const { dow, key } = thParts(instantOf(dayIndex, cfg.startMinute));
  return cfg.workdays.includes(dow) && !cfg.holidays.has(key);
}

/** ตั้งค่าที่ใช้การไม่ได้ (ไม่มีวันทำงาน / เวลาปิดก่อนเปิด) — ผู้เรียกต้อง fallback เป็น 24 ชม. */
function unusable(cfg: BusinessHoursConfig): boolean {
  return minutesPerDay(cfg) <= 0 || cfg.workdays.length === 0;
}

/**
 * เลื่อนเวลาไปยังจุดที่นาฬิกาทำการ "เริ่มเดิน" ถัดไป
 * - อยู่ในเวลาทำการอยู่แล้ว → คืนค่าเดิม
 * - ก่อนเปิดทำการของวันทำงาน → เลื่อนเป็นเวลาเปิดของวันนั้น
 * - หลังเลิกงาน / วันหยุด → เลื่อนไปเวลาเปิดของวันทำงานถัดไป
 */
export function nextBusinessStart(at: Date, cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS): Date {
  if (unusable(cfg)) return at;
  let { dayIndex, minute } = thParts(at);
  const brk = activeBreak(cfg);
  // เพดาน 400 วัน = กันวนไม่จบถ้ามีคนตั้งวันหยุดผิดจนไม่เหลือวันทำงานเลยในช่วงยาว ๆ
  for (let i = 0; i < 400; i++) {
    if (isWorkday(dayIndex, cfg)) {
      let m = minute < cfg.startMinute ? cfg.startMinute : minute;
      if (brk && m >= brk.lo && m < brk.hi) m = brk.hi; // อยู่ในช่วงพัก → เลื่อนไปตอนพักเสร็จของวันเดียวกัน
      if (m < cfg.endMinute) return instantOf(dayIndex, m);
    }
    dayIndex += 1;
    minute = 0;
  }
  return at;
}

/**
 * จำนวน "นาทีทำการ" ระหว่างสองเวลา (ไม่ติดลบ)
 * ตอบว่างานนี้ใช้เวลาไปแล้วเท่าไรโดยไม่นับนอกเวลาทำการ — เช่น เกิน SLA ไปกี่ชั่วโมง
 */
export function businessMinutesBetween(
  from: Date,
  to: Date,
  cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): number {
  if (to.getTime() <= from.getTime()) return 0;
  if (unusable(cfg)) return 0;

  const a = thParts(nextBusinessStart(from, cfg));
  const b = thParts(to);
  if (b.dayIndex < a.dayIndex) return 0;

  const brk = activeBreak(cfg);
  let total = 0;
  for (let day = a.dayIndex; day <= b.dayIndex; day++) {
    if (!isWorkday(day, cfg)) continue;
    const lo = day === a.dayIndex ? Math.min(Math.max(a.minute, cfg.startMinute), cfg.endMinute) : cfg.startMinute;
    const hi = day === b.dayIndex ? Math.min(Math.max(b.minute, cfg.startMinute), cfg.endMinute) : cfg.endMinute;
    if (hi <= lo) continue;
    let seg = hi - lo;
    if (brk) {
      const oLo = Math.max(lo, brk.lo);
      const oHi = Math.min(hi, brk.hi);
      if (oHi > oLo) seg -= oHi - oLo;
    }
    total += seg;
  }
  return total;
}

/**
 * เส้นตาย SLA — บวก "นาทีทำการ" เข้ากับเวลาเริ่ม
 * เวลาเริ่มที่อยู่นอกเวลาทำการจะถูกเลื่อนไปเริ่มนับตอนเปิดทำการรอบถัดไปเสมอ
 * (คำร้องที่แจ้ง 20:00 เริ่มจับเวลา 08:00 วันทำงานถัดไป)
 */
/** ช่วงเวลาทำการที่เหลือของวันหนึ่ง นับจาก `from` เป็นต้นไป โดยข้ามช่วงพัก (ถ้ามี) — เรียงตามเวลา */
function daySegmentsFrom(from: number, cfg: BusinessHoursConfig): { lo: number; hi: number }[] {
  const brk = activeBreak(cfg);
  if (!brk) return cfg.endMinute > from ? [{ lo: from, hi: cfg.endMinute }] : [];
  const segs: { lo: number; hi: number }[] = [];
  if (brk.lo > from) segs.push({ lo: from, hi: brk.lo });
  const afterBreak = Math.max(from, brk.hi);
  if (cfg.endMinute > afterBreak) segs.push({ lo: afterBreak, hi: cfg.endMinute });
  return segs;
}

export function addBusinessMinutes(
  start: Date,
  minutes: number,
  cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): Date {
  // ตั้งค่าพัง → กลับไปนับ 24 ชม. แบบเดิม ดีกว่าคืนค่าที่ไม่มีความหมาย
  if (unusable(cfg)) return new Date(start.getTime() + minutes * MS_PER_MIN);
  if (minutes <= 0) return nextBusinessStart(start, cfg);

  let { dayIndex, minute } = thParts(nextBusinessStart(start, cfg));
  let remaining = minutes;
  for (let i = 0; i < 4000; i++) {
    if (isWorkday(dayIndex, cfg)) {
      for (const seg of daySegmentsFrom(Math.max(minute, cfg.startMinute), cfg)) {
        const left = seg.hi - seg.lo;
        if (remaining <= left) return instantOf(dayIndex, seg.lo + remaining);
        remaining -= left;
      }
    }
    dayIndex += 1;
    minute = cfg.startMinute;
  }
  return instantOf(dayIndex, cfg.endMinute); // เพดานกันวนไม่จบ (ไม่ควรถึงในทางปฏิบัติ)
}

/** ชั่วโมงทำการ → เส้นตาย (SLA ในระบบเก็บเป็นชั่วโมง จึงมีตัวช่วยบาง ๆ ตัวนี้) */
export function addBusinessHours(
  start: Date,
  hours: number,
  cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): Date {
  return addBusinessMinutes(start, hours * 60, cfg);
}

/**
 * "N วันทำการ" นับเป็นวัน ไม่ใช่ชั่วโมง — ใช้กับ KPI M1 (เปิดสิทธิ์พนักงานใหม่ภายใน 1 วันทำการ)
 * 1 วันทำการ = เวลาทำการเต็มหนึ่งวัน นับต่อจากจุดเริ่ม (เริ่ม 16:00 ศุกร์ → ครบ 16:00 เสาร์
 * ถ้าเสาร์เป็นวันทำงาน) ไม่ใช่ "สิ้นวันถัดไป"
 */
export function addBusinessDays(
  start: Date,
  days: number,
  cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS
): Date {
  return addBusinessMinutes(start, days * minutesPerDay(cfg), cfg);
}

/** สร้าง config จากค่าที่ตั้งไว้ + รายการวันหยุด (ฝั่ง server ที่โหลด AppSetting/OrgHoliday มาแล้ว) */
export function makeBusinessHours(
  input: Partial<Omit<BusinessHoursConfig, "holidays">> & { holidays?: Iterable<string> }
): BusinessHoursConfig {
  return {
    workdays: input.workdays?.length ? input.workdays : DEFAULT_BUSINESS_HOURS.workdays,
    startMinute: input.startMinute ?? DEFAULT_BUSINESS_HOURS.startMinute,
    endMinute: input.endMinute ?? DEFAULT_BUSINESS_HOURS.endMinute,
    holidays: new Set(input.holidays ?? []),
    breakStartMinute: input.breakStartMinute ?? DEFAULT_BUSINESS_HOURS.breakStartMinute,
    breakEndMinute: input.breakEndMinute ?? DEFAULT_BUSINESS_HOURS.breakEndMinute,
  };
}

/** "HH:MM" → นาทีนับจากเที่ยงคืน (คืน null ถ้ารูปแบบผิด ให้ผู้เรียกตัดสินใจ fallback เอง) */
export function parseHhMm(v: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((v ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** นาทีนับจากเที่ยงคืน → "HH:MM" */
export function formatHhMm(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = Math.round(minute % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** วันที่ตามปฏิทินไทยของ instant หนึ่ง เป็น "YYYY-MM-DD" (ใช้จับคู่กับตารางวันหยุด) */
export function thDateKey(d: Date): string {
  return thParts(d).key;
}

/**
 * เวลาเลิกงานของ "วันที่" หนึ่ง (ไม่สนเวลาในค่า Date ที่ส่งมา เอาแค่วันตามปฏิทินไทย) — ใช้แปลง
 * `DesignRequest.committedDueDate` (คอลัมน์ @db.Date ไม่มีเวลา) เป็นเส้นตายจริงของ G1
 * (kpi/definitions.ts "เฟส 3b") อยู่ในไฟล์นี้ไม่ใช่ design/pause.ts ตามที่แผนกำหนด เพราะต้องเรียก
 * thParts/instantOf ที่เป็น private helper ของไฟล์นี้
 */
export function endOfBusinessDayTH(dateOnly: Date, cfg: BusinessHoursConfig = DEFAULT_BUSINESS_HOURS): Date {
  const { dayIndex } = thParts(dateOnly);
  return instantOf(dayIndex, cfg.endMinute);
}

/**
 * รูปแบบที่ส่งข้าม server→client boundary ได้ (ไม่มี Set — Set serialize ข้าม boundary ไม่ได้)
 *
 * อยู่ในไฟล์นี้ ไม่ใช่ในไฟล์ provider ที่เป็น "use client" — เพราะ server component ต้องเรียก
 * toBusinessHoursDto() ตอน render ถ้าฟังก์ชันอยู่ในโมดูล client จะได้ error ตอนรันจริง
 * ("Attempted to call ... from the server but ... is on the client") ซึ่ง tsc จับไม่ได้
 */
export type BusinessHoursDto = {
  workdays: number[];
  startMinute: number;
  endMinute: number;
  /** "YYYY-MM-DD" ตามปฏิทินไทย */
  holidays: string[];
  breakStartMinute: number | null;
  breakEndMinute: number | null;
};

export function toBusinessHoursDto(cfg: BusinessHoursConfig): BusinessHoursDto {
  return {
    workdays: [...cfg.workdays],
    startMinute: cfg.startMinute,
    endMinute: cfg.endMinute,
    holidays: [...cfg.holidays],
    breakStartMinute: cfg.breakStartMinute,
    breakEndMinute: cfg.breakEndMinute,
  };
}
