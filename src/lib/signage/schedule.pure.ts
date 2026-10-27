// กฎเวลาฉายของสื่อจอประชาสัมพันธ์ — ใช้ร่วมกันทั้งหน้าเล่น /tv (เลือกสื่อทุก 30 วิ) และหลังบ้าน (ป้ายเวลา ผังรายชั่วโมง)
// ห้ามพึ่ง window/DOM/server ในไฟล์นี้ · เวลาเป็นเวลาไทยเสมอ (วันที่ yyyy-mm-dd · นาทีนับจากเที่ยงคืน · วัน 0=อาทิตย์)
//
// กติกาที่ผู้ใช้ตัดสิน (2569-10-27): ในช่วงที่มีสื่อตั้งเวลาทำงาน จอเล่นเฉพาะสื่อที่ตั้งเวลา · นอกช่วงกลับไปเล่นสื่อทั่วไป (ไม่ตั้งเวลา)
// ไม่มีอะไรเลย = จอพัก · คลิปที่เล่นค้างตอนหมดช่วงให้เล่นจนจบชิ้น (ตัดสินที่หน้าเล่น)

/** ช่วงเวลาหนึ่งข้อ: ใช้กับวันในสัปดาห์ที่เลือก (`days`) หรือวันที่เดียว (`date`) อย่างใดอย่างหนึ่ง · from < to (ไม่ข้ามเที่ยงคืน) */
export type ScheduleRule = { days?: number[]; date?: string; from: string; to: string };
export type Schedule = ScheduleRule[];

export const MAX_RULES = 20;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DAY_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function hm(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
export function toMin(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}

/** อ่านค่าจาก JSON ในฐานข้อมูล/manifest — รูปแบบไม่ถูกตัดทิ้ง · ว่าง = null (เล่นทั้งวัน) */
export function parseSchedule(v: unknown): Schedule | null {
  if (!Array.isArray(v)) return null;
  const out: Schedule = [];
  for (const r of v as Record<string, unknown>[]) {
    if (!r || typeof r.from !== "string" || typeof r.to !== "string" || !HM.test(r.from) || !HM.test(r.to)) continue;
    if (typeof r.date === "string" && ISO.test(r.date)) out.push({ date: r.date, from: r.from, to: r.to });
    else if (Array.isArray(r.days)) {
      const days = [...new Set(r.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
      if (days.length) out.push({ days, from: r.from, to: r.to });
    }
  }
  return out.length ? out : null;
}

/** ตรวจกฎทั้งหมด — คืนข้อความแรกที่ผิด หรือ null · วันที่ต้องอยู่ในช่วงฉายของสื่อ */
export function validateSchedule(s: unknown, startsOn: string, endsOn: string | null): string | null {
  if (s === null || s === undefined) return null;
  if (!Array.isArray(s)) return "รูปแบบเวลาฉายไม่ถูกต้อง";
  if (s.length === 0) return "เพิ่มช่วงเวลาอย่างน้อย 1 ช่วง หรือเลือก \"ทั้งวัน\"";
  if (s.length > MAX_RULES) return `ตั้งได้ไม่เกิน ${MAX_RULES} ช่วง`;
  for (let i = 0; i < s.length; i++) {
    const r = s[i] as Partial<ScheduleRule> | null;
    const n = `ช่วงที่ ${i + 1}`;
    if (!r || typeof r !== "object") return `${n}: รูปแบบไม่ถูกต้อง`;
    if (typeof r.from !== "string" || !HM.test(r.from) || typeof r.to !== "string" || !HM.test(r.to)) return `${n}: ใส่เวลาเริ่มและจบ`;
    if (toMin(r.from) >= toMin(r.to)) return `${n}: เวลาจบต้องหลังเวลาเริ่ม (ข้ามเที่ยงคืนไม่ได้ ให้แยกเป็น 2 ช่วง)`;
    if (r.date !== undefined) {
      if (typeof r.date !== "string" || !ISO.test(r.date) || new Date(`${r.date}T00:00:00Z`).toISOString().slice(0, 10) !== r.date) return `${n}: เลือกวันที่`;
      if (r.date < startsOn || (endsOn !== null && r.date > endsOn)) return `${n}: วันที่อยู่นอกช่วงเริ่มฉาย–หมดอายุ`;
    } else if (!Array.isArray(r.days) || r.days.length === 0 || r.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      return `${n}: เลือกวันอย่างน้อย 1 วัน`;
    }
  }
  return null;
}

/** วันในสัปดาห์ของวันที่ yyyy-mm-dd (คิดด้วย UTC ได้เพราะเป็นข้อความวันที่ไทยอยู่แล้ว) */
export function dowOf(dayKey: string): number {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function ruleOnDay(r: ScheduleRule, dayKey: string, dow: number): boolean {
  return r.date !== undefined ? r.date === dayKey : (r.days ?? []).includes(dow);
}

/** สื่อที่ตั้งเวลา "ทำงานอยู่" ณ นาทีนี้ของวันนี้ไหม (ไม่มีกฎ = ไม่ใช่สื่อตั้งเวลา → false) */
export function scheduleActive(s: Schedule | null, dayKey: string, minute: number): boolean {
  if (!s) return false;
  const dow = dowOf(dayKey);
  return s.some((r) => ruleOnDay(r, dayKey, dow) && minute >= toMin(r.from) && minute < toMin(r.to));
}

/**
 * รายการที่จอควรเล่นตอนนี้ (เรียงตามลำดับเดิม): มีสื่อตั้งเวลาทำงาน → เฉพาะชิ้นนั้น ๆ · ไม่มี → สื่อทั่วไปทั้งหมด
 * สื่อตั้งเวลาที่ยังไม่ถึง/เลยช่วง ไม่ถูกเล่นเลย
 */
export function playableNow<T extends { schedule?: Schedule | null }>(items: T[], dayKey: string, minute: number): T[] {
  const timed = items.filter((i) => i.schedule && scheduleActive(i.schedule, dayKey, minute));
  return timed.length ? timed : items.filter((i) => !i.schedule);
}

/** ชิ้นถัดไปต่อจากชิ้นที่เพิ่งเล่น (หาตาม id เพราะรายการเปลี่ยนตามเวลาได้) — ไม่เจอ = เริ่มชิ้นแรก */
export function nextAfter<T extends { id: number }>(list: T[], lastId: number | null): T | null {
  if (!list.length) return null;
  const i = lastId === null ? -1 : list.findIndex((x) => x.id === lastId);
  return list[(i + 1) % list.length];
}

/** เวลาไทยจาก epoch ms — วันที่ + นาทีของวัน (UTC+7 ไม่มี DST) */
export function thaiClock(ms: number): { dayKey: string; minute: number } {
  const d = new Date(ms + 7 * 3600_000);
  return { dayKey: d.toISOString().slice(0, 10), minute: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

function thShort(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${TH_MONTH[m - 1]}`;
}
/** ป้ายวันของกฎ: "ทุกวัน" · "จ.–ศ." · "ส. อา." · "28 ต.ค." */
export function ruleDayLabel(r: ScheduleRule): string {
  if (r.date !== undefined) return thShort(r.date);
  const d = [...(r.days ?? [])].sort();
  if (d.length === 7) return "ทุกวัน";
  if (d.join() === "1,2,3,4,5") return "จ.–ศ.";
  if (d.join() === "1,2,3,4,5,6") return "จ.–ส.";
  return [...d.filter((x) => x !== 0), ...d.filter((x) => x === 0)].map((x) => DAY_SHORT[x]).join(" ");
}
export function ruleLabel(r: ScheduleRule): string {
  return `${ruleDayLabel(r)} ${r.from}–${r.to}`;
}
/** ป้ายสั้นในผัง: กฎแรก + จำนวนที่เหลือ */
export function scheduleShort(s: Schedule | null): string | null {
  if (!s) return null;
  return ruleLabel(s[0]) + (s.length > 1 ? ` · +${s.length - 1}` : "");
}

/** outside = ช่วงตั้งเวลาที่อยู่นอกเวลาเปิดจอ — หน้าเล่นไม่ปิดเองตามเวลา จึงเล่นจริงถ้าทีวียังเปิดอยู่ */
export type DaySeg = { from: number; to: number; kind: "off" | "timed" | "general" | "empty"; ids: number[]; outside?: boolean };

/**
 * ผังรายชั่วโมงของจอหนึ่งวัน: ตัดวันเป็นช่วงตามขอบของกฎ + เวลาเปิด-ปิด แล้วรวมช่วงติดกันที่เหมือนกัน
 * items = สื่อที่ขึ้นจอนี้ได้ในวันนั้นแล้ว (เป้าหมาย/แนว/ช่วงวันผ่าน) เรียงตามลำดับเล่น · open=null = จอปิดทั้งวัน
 */
export function dayPlan(
  items: { id: number; schedule: Schedule | null }[], dayKey: string, open: { from: number; to: number } | null,
): DaySeg[] {
  const edges = new Set<number>([0, 1440]);
  if (open) { edges.add(open.from); edges.add(open.to); }
  const dow = dowOf(dayKey);
  for (const i of items) for (const r of i.schedule ?? []) if (ruleOnDay(r, dayKey, dow)) { edges.add(toMin(r.from)); edges.add(toMin(r.to)); }
  const pts = [...edges].sort((a, b) => a - b);
  const segs: DaySeg[] = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1];
    let seg: DaySeg;
    if (!open || a < open.from || a >= open.to) {
      const timed = playableNow(items, dayKey, a).filter((x) => x.schedule);
      seg = timed.length
        ? { from: a, to: b, kind: "timed", ids: timed.map((x) => x.id), outside: true }
        : { from: a, to: b, kind: "off", ids: [] };
    } else {
      const list = playableNow(items, dayKey, a);
      const timed = list.some((x) => x.schedule);
      seg = { from: a, to: b, kind: list.length === 0 ? "empty" : timed ? "timed" : "general", ids: list.map((x) => x.id) };
    }
    const prev = segs[segs.length - 1];
    if (prev && prev.kind === seg.kind && prev.ids.join() === seg.ids.join() && !!prev.outside === !!seg.outside) prev.to = b;
    else segs.push(seg);
  }
  return segs;
}
