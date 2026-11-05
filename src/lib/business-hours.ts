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
  /**
   * วันลาของผู้ให้บริการ **ของช่องรับงานเดียว** — "YYYY-MM-DD" → ช่วงที่ไม่อยู่ (เพิ่ม 2569-11-05)
   * ใส่ค่านี้ผ่าน `withStreamLeave()` เท่านั้น ห้ามใส่ใน config กลาง เพราะ config กลางใช้กับทุกช่อง —
   * IT ลาแล้วนาฬิกาของ HIS/CRM ต้องเดินตามปกติ · ไม่มีค่า = ไม่มีวันลา (พฤติกรรมเดิมทุกอย่าง)
   */
  leaves?: ReadonlyMap<string, LeavePart>;
  /** วันลาแยกตามช่องรับงาน (RequestStream.code → leaves) — ตัวดิบที่ `withStreamLeave()` ดึงไปใส่ `leaves`
   *  ผูกด้วยรหัสช่อง ไม่ใช่ id เพราะทุกจุดที่คิด SLA มี `stream.code` อยู่แล้ว (mergeStreamSla ต้องใช้) */
  streamLeaves?: ReadonlyMap<string, ReadonlyMap<string, LeavePart>>;
  /** เวลาที่กรอกวันลาแต่ละวัน (ms) ของช่องที่เลือกแล้ว — ใช้กับเส้นตายแบบ "วันที่ยืนยันส่ง" (`unforeseenLeaveMinutes`) */
  leaveRecordedAt?: ReadonlyMap<string, number>;
  /** ตัวดิบของ `leaveRecordedAt` แยกตามช่อง */
  streamLeaveRecordedAt?: ReadonlyMap<string, ReadonlyMap<string, number>>;
};

/** รหัสที่ใช้แทน "ช่อง" ของงานกราฟิกในวันลา — งานกราฟิกไม่ใช่ RequestStream (ห้ามสร้าง stream ชื่อนี้) */
export const DESIGN_LEAVE_KEY = "design";

/**
 * ช่วงของวันลา — "am" = ลาครึ่งเช้า (ตั้งแต่เปิดทำการถึงพักเที่ยงจบ) · "pm" = ลาครึ่งบ่าย (ตั้งแต่เริ่มพักถึงเลิกงาน)
 * ไม่มีช่วงพัก = แบ่งครึ่งที่กึ่งกลางเวลาทำการ
 */
export type LeavePart = "full" | "am" | "pm";

/**
 * config ของช่องรับงานหนึ่ง = config กลาง + วันลาของช่องนั้น — ทุกจุดที่คิด SLA ของคำร้องต้องเรียกตัวนี้
 * ด้วยรหัสช่อง (`stream.code`) ของคำร้อง ก่อนส่ง cfg ต่อให้ resolveDueDate/addBusinessMinutes/computeRequestPausedMinutes
 * ช่องที่ไม่มีวันลาได้ config เดิมกลับไป (ตัวเดียวกัน) · ผลถูกจำไว้ต่อ config กลาง จึงเรียกในลูปได้ไม่เปลือง
 */
const streamCfgCache = new WeakMap<BusinessHoursConfig, Map<string, BusinessHoursConfig>>();
export function withStreamLeave(cfg: BusinessHoursConfig, streamCode: string | null | undefined): BusinessHoursConfig {
  if (!streamCode) return cfg;
  const leaves = cfg.streamLeaves?.get(streamCode);
  if (!leaves || leaves.size === 0) return cfg;
  let byStream = streamCfgCache.get(cfg);
  if (!byStream) { byStream = new Map(); streamCfgCache.set(cfg, byStream); }
  let out = byStream.get(streamCode);
  if (!out) { out = { ...cfg, leaves, leaveRecordedAt: cfg.streamLeaveRecordedAt?.get(streamCode) }; byStream.set(streamCode, out); }
  return out;
}

/**
 * นาทีทำการที่หายไปเพราะวันลา ในช่วง [from, to] — นับเฉพาะวันลาที่ **กรอกหลัง** `from`
 * ใช้กับเส้นตายที่คนทำงานตั้งเอง (วันที่ยืนยันส่งของงานกราฟิก, วันที่โปรแกรมเมอร์ประเมิน): วันลาที่กรอกไว้ก่อนแล้ว
 * ถือว่ารู้อยู่ตอนตั้งวันส่ง ไม่เลื่อนให้ซ้ำ · วันลาที่กรอกทีหลัง (ป่วยกะทันหัน) เลื่อนวันส่งออกไปเท่าที่หายไป
 * cfg ต้องผ่าน withStreamLeave มาแล้ว ไม่งั้นคืน 0 เสมอ
 */
export function unforeseenLeaveMinutes(from: Date, to: Date, cfg: BusinessHoursConfig): number {
  if (!cfg.leaves?.size || to.getTime() <= from.getTime()) return 0;
  const recorded = cfg.leaveRecordedAt;
  const picked = new Map<string, LeavePart>();
  for (const [date, part] of cfg.leaves) {
    const at = recorded?.get(date);
    if (at == null || at > from.getTime()) picked.set(date, part);
  }
  if (picked.size === 0) return 0;
  const plain: BusinessHoursConfig = { ...cfg, leaves: undefined };
  const only: BusinessHoursConfig = { ...cfg, leaves: picked };
  return Math.max(0, businessMinutesBetween(from, to, plain) - businessMinutesBetween(from, to, only));
}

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

/** ช่วงเวลาทำการเต็มของวันทำงานหนึ่งวัน (หักช่วงพักแล้ว) — ยังไม่สนวันหยุด/วันลา */
function baseSegments(cfg: BusinessHoursConfig): { lo: number; hi: number }[] {
  const brk = activeBreak(cfg);
  if (!brk) return [{ lo: cfg.startMinute, hi: cfg.endMinute }];
  const segs: { lo: number; hi: number }[] = [];
  if (brk.lo > cfg.startMinute) segs.push({ lo: cfg.startMinute, hi: brk.lo });
  if (cfg.endMinute > brk.hi) segs.push({ lo: brk.hi, hi: cfg.endMinute });
  return segs;
}

/** จุดแบ่งครึ่งวันของวันลาครึ่งวัน: ครึ่งเช้าจบที่ "พักเสร็จ" ครึ่งบ่ายเริ่มที่ "เริ่มพัก" · ไม่มีพัก = กึ่งกลาง */
function halfDaySplit(cfg: BusinessHoursConfig): { amEnd: number; pmStart: number } {
  const brk = activeBreak(cfg);
  if (brk) return { amEnd: brk.hi, pmStart: brk.lo };
  const mid = Math.round((cfg.startMinute + cfg.endMinute) / 2);
  return { amEnd: mid, pmStart: mid };
}

/**
 * ช่วงที่นาฬิกาเดินจริงของวันหนึ่ง เรียงตามเวลา — รวมวันหยุดประจำสัปดาห์ วันหยุดองค์กร ช่วงพัก และวันลาของช่อง
 * ทุกฟังก์ชันด้านล่างเดินวันผ่านตัวนี้ตัวเดียว ไม่งั้นวันลาครึ่งวันจะนับไม่ตรงกันระหว่างเส้นตายกับเวลาที่ใช้
 */
function daySegments(dayIndex: number, cfg: BusinessHoursConfig): { lo: number; hi: number }[] {
  if (!isWorkday(dayIndex, cfg)) return [];
  const segs = baseSegments(cfg);
  if (!cfg.leaves?.size) return segs;
  const part = cfg.leaves.get(thParts(instantOf(dayIndex, cfg.startMinute)).key);
  if (!part) return segs;
  if (part === "full") return [];
  const { amEnd, pmStart } = halfDaySplit(cfg);
  // ครึ่งเช้า = นาฬิกาเดินตั้งแต่ amEnd · ครึ่งบ่าย = นาฬิกาเดินถึง pmStart
  const [cutLo, cutHi] = part === "am" ? [-Infinity, amEnd] : [pmStart, Infinity];
  const out: { lo: number; hi: number }[] = [];
  for (const s of segs) {
    if (s.hi <= cutLo || s.lo >= cutHi) { out.push(s); continue; }
    if (s.lo < cutLo) out.push({ lo: s.lo, hi: cutLo });
    if (s.hi > cutHi) out.push({ lo: cutHi, hi: s.hi });
  }
  return out;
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
  // เพดาน 400 วัน = กันวนไม่จบถ้ามีคนตั้งวันหยุดผิดจนไม่เหลือวันทำงานเลยในช่วงยาว ๆ
  for (let i = 0; i < 400; i++) {
    // อยู่ในช่วงพัก/ครึ่งวันที่ลา → เลื่อนไปต้นช่วงถัดไปของวันเดียวกัน
    for (const s of daySegments(dayIndex, cfg)) {
      if (minute < s.hi) return instantOf(dayIndex, Math.max(minute, s.lo));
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

  let total = 0;
  for (let day = a.dayIndex; day <= b.dayIndex; day++) {
    const lo = day === a.dayIndex ? a.minute : -Infinity;
    const hi = day === b.dayIndex ? b.minute : Infinity;
    for (const s of daySegments(day, cfg)) {
      const oLo = Math.max(lo, s.lo);
      const oHi = Math.min(hi, s.hi);
      if (oHi > oLo) total += oHi - oLo;
    }
  }
  return total;
}

/** ช่วงเวลาทำการที่เหลือของวันหนึ่ง นับจาก `from` เป็นต้นไป (ข้ามช่วงพักและครึ่งวันที่ลา) — เรียงตามเวลา */
function daySegmentsFrom(dayIndex: number, from: number, cfg: BusinessHoursConfig): { lo: number; hi: number }[] {
  const out: { lo: number; hi: number }[] = [];
  for (const s of daySegments(dayIndex, cfg)) {
    if (s.hi > from) out.push({ lo: Math.max(s.lo, from), hi: s.hi });
  }
  return out;
}

/**
 * เส้นตาย SLA — บวก "นาทีทำการ" เข้ากับเวลาเริ่ม
 * เวลาเริ่มที่อยู่นอกเวลาทำการจะถูกเลื่อนไปเริ่มนับตอนเปิดทำการรอบถัดไปเสมอ
 * (คำร้องที่แจ้ง 20:00 เริ่มจับเวลา 08:00 วันทำงานถัดไป)
 */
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
    for (const seg of daySegmentsFrom(dayIndex, minute, cfg)) {
      const left = seg.hi - seg.lo;
      if (remaining <= left) return instantOf(dayIndex, seg.lo + remaining);
      remaining -= left;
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
  input: Partial<Omit<BusinessHoursConfig, "holidays" | "leaves" | "streamLeaves">> & {
    holidays?: Iterable<string>;
    /** วันลาของผู้ให้บริการ แตกเป็นรายวันแล้ว (ตาราง ServiceLeave → expandServiceLeaves) */
    leaveDays?: Iterable<ServiceLeaveDay>;
  }
): BusinessHoursConfig {
  const cfg: BusinessHoursConfig = {
    workdays: input.workdays?.length ? input.workdays : DEFAULT_BUSINESS_HOURS.workdays,
    startMinute: input.startMinute ?? DEFAULT_BUSINESS_HOURS.startMinute,
    endMinute: input.endMinute ?? DEFAULT_BUSINESS_HOURS.endMinute,
    holidays: new Set(input.holidays ?? []),
    breakStartMinute: input.breakStartMinute ?? DEFAULT_BUSINESS_HOURS.breakStartMinute,
    breakEndMinute: input.breakEndMinute ?? DEFAULT_BUSINESS_HOURS.breakEndMinute,
  };
  const streamLeaves = new Map<string, Map<string, LeavePart>>();
  const recordedAt = new Map<string, Map<string, number>>();
  for (const d of input.leaveDays ?? []) {
    let m = streamLeaves.get(d.streamCode);
    if (!m) { m = new Map(); streamLeaves.set(d.streamCode, m); }
    const prev = m.get(d.date);
    // ลาครึ่งเช้า + ครึ่งบ่ายวันเดียวกัน (กรอกเป็นสองรายการ) = ลาทั้งวัน
    m.set(d.date, !prev || prev === d.part ? d.part : "full");
    if (d.recordedAt) {
      const at = Date.parse(d.recordedAt);
      let r = recordedAt.get(d.streamCode);
      if (!r) { r = new Map(); recordedAt.set(d.streamCode, r); }
      // สองรายการวันเดียวกัน → ถือเวลาที่กรอกก่อน (รู้ล่วงหน้าตั้งแต่ตอนนั้นแล้ว)
      if (Number.isFinite(at)) r.set(d.date, Math.min(r.get(d.date) ?? Infinity, at));
    }
  }
  if (streamLeaves.size) cfg.streamLeaves = streamLeaves;
  if (recordedAt.size) cfg.streamLeaveRecordedAt = recordedAt;
  return cfg;
}

/** วันลาหนึ่งวันของช่องรับงานหนึ่งช่อง — รูปแบบที่ส่งข้าม server→client ได้ */
export type ServiceLeaveDay = {
  /** RequestStream.code หรือ DESIGN_LEAVE_KEY */
  streamCode: string; date: string; part: LeavePart;
  /** เวลาที่กรอกรายการวันลา (ISO) — ใช้ตัดสินว่ารู้ล่วงหน้าหรือไม่ (unforeseenLeaveMinutes) */
  recordedAt?: string;
};

/**
 * แตกรายการวันลา (ช่วงวันที่ startDate–endDate) เป็นรายวัน — ครึ่งวันมีได้เฉพาะรายการวันเดียว
 * (ถ้าช่วงหลายวันแต่ part ไม่ใช่ full ให้ถือเป็น full กันข้อมูลแปลก ๆ ไม่ให้นับผิดเงียบ ๆ)
 * วันที่รับเป็น "YYYY-MM-DD" ตามปฏิทินไทย · เพดาน 366 วันต่อรายการ
 */
export function expandServiceLeaves(
  rows: readonly { streamCode: string; startDate: string; endDate: string; part: LeavePart; recordedAt?: string }[]
): ServiceLeaveDay[] {
  const out: ServiceLeaveDay[] = [];
  for (const r of rows) {
    const a = Date.parse(`${r.startDate}T00:00:00Z`), b = Date.parse(`${r.endDate}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) continue;
    const part: LeavePart = a === b ? r.part : "full";
    for (let t = a, i = 0; t <= b && i < 366; t += MS_PER_DAY, i++) {
      out.push({ streamCode: r.streamCode, date: new Date(t).toISOString().slice(0, 10), part, ...(r.recordedAt ? { recordedAt: r.recordedAt } : {}) });
    }
  }
  return out;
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
  /** วันลาของผู้ให้บริการรายวัน (ทุกช่อง) — ฝั่ง client เลือกช่องเองด้วย withStreamLeave() */
  leaveDays: ServiceLeaveDay[];
};

export function toBusinessHoursDto(cfg: BusinessHoursConfig): BusinessHoursDto {
  const leaveDays: ServiceLeaveDay[] = [];
  for (const [streamCode, m] of cfg.streamLeaves ?? []) {
    const rec = cfg.streamLeaveRecordedAt?.get(streamCode);
    for (const [date, part] of m) {
      const at = rec?.get(date);
      leaveDays.push({ streamCode, date, part, ...(at != null ? { recordedAt: new Date(at).toISOString() } : {}) });
    }
  }
  return {
    workdays: [...cfg.workdays],
    startMinute: cfg.startMinute,
    endMinute: cfg.endMinute,
    holidays: [...cfg.holidays],
    breakStartMinute: cfg.breakStartMinute,
    breakEndMinute: cfg.breakEndMinute,
    leaveDays,
  };
}
