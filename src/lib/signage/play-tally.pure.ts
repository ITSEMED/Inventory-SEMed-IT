// ตัวนับยอดการเล่นฝั่งทีวี (ชุด C — รายงานการออกอากาศ) — pure ใช้ได้ทั้งหน้าเล่น /tv และเทสต์
// สเปก: docs/superpowers/specs/2026-10-28-signage-play-report-design.md ข้อ 1
// เวลาไทยคิดด้วย offset คงที่ +7 (ไม่มี DST) ไม่พึ่ง TZ ของเครื่อง (ทีวีตั้งเขตเวลาเพี้ยนได้)

export type PlayKind = "media" | "bcast" | "guest" | "idle";
/** คีย์ = "YYYY-MM-DD|H|kind|ref" (วัน/ชั่วโมงตามเวลาไทย) · sec เก็บทศนิยม ปัดตอนส่ง (tallyRows) */
export type Tally = Record<string, { plays: number; sec: number }>;
export type PlayRow = { day: string; hour: number; kind: PlayKind; ref: number; plays: number; sec: number };

const TH_OFFSET_MS = 7 * 3600_000;
const HOUR_MS = 3600_000;

export function thHourParts(ms: number): { day: string; hour: number } {
  const d = new Date(ms + TH_OFFSET_MS);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

const keyOf = (ms: number, kind: PlayKind, ref: number) => {
  const p = thHourParts(ms);
  return `${p.day}|${p.hour}|${kind}|${ref}`;
};

function bump(t: Tally, key: string, plays: number, sec: number): Tally {
  const cur = t[key] ?? { plays: 0, sec: 0 };
  return { ...t, [key]: { plays: cur.plays + plays, sec: cur.sec + sec } };
}

/** บวกวินาทีของช่วง [fromMs, toMs) แบ่งเข้าแต่ละชั่วโมงไทยที่คาบเกี่ยว */
export function addSpan(t: Tally, kind: PlayKind, ref: number, fromMs: number, toMs: number): Tally {
  let out = t;
  let a = fromMs;
  while (a < toMs) {
    // ขอบชั่วโมงถัดไป (offset +7 เป็นจำนวนชั่วโมงเต็ม ขอบชั่วโมงไทยจึงตรงกับขอบชั่วโมง UTC)
    const b = Math.min(toMs, Math.floor(a / HOUR_MS) * HOUR_MS + HOUR_MS);
    out = bump(out, keyOf(a, kind, ref), 0, (b - a) / 1000);
    a = b;
  }
  return out;
}

export function addPlay(t: Tally, kind: PlayKind, ref: number, atMs: number): Tally {
  return bump(t, keyOf(atMs, kind, ref), 1, 0);
}

/**
 * ปลายเวลาที่ใช้นับ: ห่างจากครั้งก่อนไม่เกิน maxGapMs = นับถึงตอนนี้ · เกิน (แท็บถูกพัก/ทีวี standby) = นับแค่ fallbackMs
 * นาฬิกาถอยหลัง = ไม่นับ
 */
export function capSpan(lastMs: number, nowMs: number, maxGapMs = 90_000, fallbackMs = 30_000): number {
  if (nowMs <= lastMs) return lastMs;
  return nowMs - lastMs > maxGapMs ? lastMs + fallbackMs : nowMs;
}

/** เก็บไม่เกิน maxKeys คีย์ — ทิ้งวันที่เก่าที่สุดทั้งวันก่อน (ทีวีออฟไลน์นานมาก) */
export function trimTally(t: Tally, maxKeys = 2000): Tally {
  const keys = Object.keys(t);
  if (keys.length <= maxKeys) return t;
  const days = [...new Set(keys.map((k) => k.slice(0, 10)))].sort();
  const out: Tally = { ...t };
  let n = keys.length;
  for (const d of days) {
    if (n <= maxKeys) break;
    for (const k of keys) if (k.startsWith(d)) { delete out[k]; n--; }
  }
  return out;
}

export function tallyRows(t: Tally): PlayRow[] {
  const rows: PlayRow[] = [];
  for (const [k, v] of Object.entries(t)) {
    const sec = Math.round(v.sec);
    if (sec === 0 && v.plays === 0) continue;
    const [day, hour, kind, ref] = k.split("|");
    rows.push({ day, hour: Number(hour), kind: kind as PlayKind, ref: Number(ref), plays: v.plays, sec });
  }
  return rows;
}

export function mergeTally(a: Tally, b: Tally): Tally {
  let out = a;
  for (const [k, v] of Object.entries(b)) out = bump(out, k, v.plays, v.sec);
  return out;
}

/** วันแรกที่ยังเก็บยอดไว้ (yyyy-mm-dd) = วันที่ 1 ของเดือนเมื่อ 13 เดือนก่อน ตามเวลาไทย — งานรายวันลบ stat ที่เก่ากว่านี้ */
export function playStatCutoff(nowMs: number): string {
  const [y, m] = thHourParts(nowMs).day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 - 13, 1)).toISOString().slice(0, 10);
}
