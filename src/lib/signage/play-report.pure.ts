// สูตรรายงานการออกอากาศ (ชุด C) — แหล่งเดียว ใช้ร่วมกันทั้งหน้า /signage/report, PDF และ Excel
// สเปก: docs/superpowers/specs/2026-10-28-signage-play-report-design.md ข้อ 5 · pure (ห้าม import server/prisma/next)
// วัน/ชั่วโมงทั้งหมดเป็นเวลาไทย (stat เก็บตามเวลาไทยอยู่แล้ว) — คิดวันในสัปดาห์จาก yyyy-mm-dd ตรง ๆ ไม่พึ่ง TZ
import type { PlayKind } from "./play-tally.pure";
import { type Hours, type MediaLite, type Orientation, targetsScreen } from "./signage.pure";
import { broadcastTargetsScreen } from "./broadcast.pure";

export type StatRow = { day: string; hour: number; screenId: number; kind: PlayKind; refId: number; plays: number; seconds: number };
export type ReportScreen = { id: number; name: string; siteId: number; siteName: string; orientation: Orientation; hours: Hours };
export type ReportMedia = {
  key: string; kind: "media" | "bcast"; refId: number; name: string; typeLabel: string; owner: string | null; thumbUrl: string | null;
  startsOn: string; endsOn: string | null; // วันไทย yyyy-mm-dd (ประกาศ: วันของ startsAt/endsAt)
  lite: MediaLite | null; // สื่อ: กติกาเป้าหมาย + แนวภาพเดียวกับหน้าเล่น
  bcTargets: { mode: "all" | "sites" | "screens"; siteIds: number[]; screenIds: number[] } | null; // ประกาศ
};
export type Range = { from: string; to: string };
export type Status = "ok" | "part" | "none";
export type MediaRow = {
  key: string; kind: "media" | "bcast"; refId: number; name: string; typeLabel: string; owner: string | null; thumbUrl: string | null;
  plays: number; seconds: number; daysAired: number; daysPlanned: number;
  targetIds: number[]; playedIds: number[]; status: Status;
  perScreen: { screenId: number; plays: number; seconds: number; inTarget: boolean }[];
  perDay: { day: string; plays: number }[];
};
export type CellKind = "down" | "closed" | "idle" | "l1" | "l2" | "l3" | "on";
export type Gap = { day: string; from: string; to: string | null; kind: "down" | "idle" }; // from = "allday" → to = null
export type ScreenRow = {
  id: number; name: string; siteName: string;
  onlineSecPerDay: number | null; expectedMinPerDay: number | null; pct: number | null; plays: number; status: Status;
  cells: Record<string, CellKind[]>; gaps: Gap[]; perMedia: { key: string; plays: number; seconds: number }[];
};

const DAY_MS = 86_400_000;
const TH_OFFSET_MS = 7 * 3600_000;
/** ชั่วโมงที่จบไม่ถึงเท่านี้ก่อนตอนนี้ ยังไม่ตัดสินว่าดับ (ทีวีส่งยอดทุก 5 นาที) */
const PENDING_MS = 10 * 60_000;

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const fmtHm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;

export function listDays(r: Range): string[] {
  const out: string[] = [];
  for (let d = r.from; d <= r.to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

/** ช่วงวันจากค่าใน URL: "7" | "14" | "m" (เดือนนี้ถึงวันนี้) | "pm" (เดือนก่อนทั้งเดือน) | "yyyy-mm-dd..yyyy-mm-dd" · ผิดรูป = 14 วัน */
/** ช่วงวันกำหนดเองยาวสุด — ยอดดิบรายชั่วโมงทั้งช่วงถูกส่งลงเบราว์เซอร์ */
export const MAX_CUSTOM_DAYS = 92;
export function resolveRange(key: string, todayISO: string): Range {
  const last = (n: number) => ({ from: addDays(todayISO, -(n - 1)), to: todayISO });
  if (key === "7") return last(7);
  if (key === "m") return { from: `${todayISO.slice(0, 8)}01`, to: todayISO };
  if (key === "pm") {
    const firstThis = `${todayISO.slice(0, 8)}01`;
    const lastPrev = addDays(firstThis, -1);
    return { from: `${lastPrev.slice(0, 8)}01`, to: lastPrev };
  }
  const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(key);
  if (m && isDay(m[1]) && isDay(m[2]) && m[1] <= m[2] && listDays({ from: m[1], to: m[2] }).length <= MAX_CUSTOM_DAYS) return { from: m[1], to: m[2] };
  return last(14);
}

/** นาทีที่ชั่วโมงนี้ซ้อนกับเวลาเปิดจอ — วันหยุดองค์กร/วันที่ไม่อยู่ใน days = 0 */
export function expectedMinutes(h: Hours, day: string, hour: number, holidays: ReadonlySet<string>): number {
  if (holidays.has(day) || !h.days.includes(weekday(day))) return 0;
  const a = Math.max(hour * 60, hm(h.open)), b = Math.min(hour * 60 + 60, hm(h.close));
  return Math.max(0, b - a);
}

export function missingMediaName(kind: "media" | "bcast", refId: number): string {
  return kind === "bcast" ? `ประกาศที่ลบแล้ว #${refId}` : `สื่อที่ลบแล้ว #${refId}`;
}

// ───────────── ต่อสื่อ ─────────────

/**
 * dataFrom = วันแรกที่มียอดในระบบ — วันก่อนหน้านั้น "ยังไม่มีข้อมูล" ไม่ใช่ "ไม่ได้เล่น" (สเปก: ข้อจำกัดที่ยอมรับแล้ว)
 * จึงไม่นับเป็นวันที่ตั้งไว้ และไม่ตัดสินว่าจอดับ
 */
export function mediaReport(args: { stats: StatRow[]; media: ReportMedia[]; screens: ReportScreen[]; range: Range; dataFrom?: string | null }): MediaRow[] {
  const { stats, media, screens, range } = args;
  const days = listDays(range).filter((d) => !args.dataFrom || d >= args.dataFrom);
  const screenOrder = new Map(screens.map((s, i) => [s.id, i]));
  type Agg = { plays: number; seconds: number; perScreen: Map<number, { plays: number; seconds: number }>; perDay: Map<string, number>; aired: Set<string> };
  const agg = new Map<string, Agg>();
  for (const s of stats) {
    if (s.kind !== "media" && s.kind !== "bcast") continue;
    if (!screenOrder.has(s.screenId) || s.day < range.from || s.day > range.to) continue;
    const key = `${s.kind}:${s.refId}`;
    let a = agg.get(key);
    if (!a) { a = { plays: 0, seconds: 0, perScreen: new Map(), perDay: new Map(), aired: new Set() }; agg.set(key, a); }
    a.plays += s.plays; a.seconds += s.seconds;
    const ps = a.perScreen.get(s.screenId) ?? { plays: 0, seconds: 0 };
    ps.plays += s.plays; ps.seconds += s.seconds;
    a.perScreen.set(s.screenId, ps);
    a.perDay.set(s.day, (a.perDay.get(s.day) ?? 0) + s.plays);
    if (s.plays > 0 || s.seconds > 0) a.aired.add(s.day);
  }

  const list = [...media];
  const known = new Set(media.map((m) => m.key));
  for (const key of agg.keys()) {
    if (known.has(key)) continue;
    const [kind, ref] = key.split(":");
    const k = kind as "media" | "bcast", refId = Number(ref);
    list.push({ key, kind: k, refId, name: missingMediaName(k, refId), typeLabel: k === "bcast" ? "ประกาศด่วน" : "—", owner: null, thumbUrl: null, startsOn: range.from, endsOn: null, lite: null, bcTargets: null });
  }

  const rows = list.flatMap((m): MediaRow[] => {
    const a = agg.get(m.key);
    const targetIds = screens.filter((s) =>
      m.lite ? targetsScreen(m.lite, s) : m.bcTargets ? broadcastTargetsScreen({ targetMode: m.bcTargets.mode, siteIds: m.bcTargets.siteIds, screenIds: m.bcTargets.screenIds }, s) : false,
    ).map((s) => s.id);
    const playedIds = a ? [...a.perScreen.entries()].filter(([, v]) => v.seconds > 0 || v.plays > 0).map(([id]) => id).sort((x, y) => screenOrder.get(x)! - screenOrder.get(y)!) : [];
    const daysPlanned = days.filter((d) => d >= m.startsOn && (m.endsOn === null || d <= m.endsOn)).length;
    const seconds = a?.seconds ?? 0;
    // ไม่มีจอเป้าหมายในรายงานนี้ (กรองสาขาอื่น / แนวภาพไม่ตรงจอใด / จอเป้าหมายถูกลบ) และไม่มียอด = ไม่เกี่ยวกับรายงานนี้
    if (targetIds.length === 0 && !a) return [];
    const playedSet = new Set(playedIds);
    const status: Status = daysPlanned > 0 && seconds === 0 && (a?.plays ?? 0) === 0 ? "none"
      : daysPlanned > 0 && targetIds.some((id) => !playedSet.has(id)) ? "part" : "ok";
    const ids = [...new Set([...targetIds, ...playedIds])].sort((x, y) => screenOrder.get(x)! - screenOrder.get(y)!);
    const targetSet = new Set(targetIds);
    return [{
      key: m.key, kind: m.kind, refId: m.refId, name: m.name, typeLabel: m.typeLabel, owner: m.owner, thumbUrl: m.thumbUrl,
      plays: a?.plays ?? 0, seconds, daysAired: a?.aired.size ?? 0, daysPlanned, targetIds, playedIds, status,
      perScreen: ids.map((id) => ({ screenId: id, plays: a?.perScreen.get(id)?.plays ?? 0, seconds: a?.perScreen.get(id)?.seconds ?? 0, inTarget: targetSet.has(id) })),
      perDay: days.map((d) => ({ day: d, plays: a?.perDay.get(d) ?? 0 })),
    }];
  });
  return rows.sort((x, y) => y.plays - x.plays || y.seconds - x.seconds || x.name.localeCompare(y.name, "th"));
}

// ───────────── ต่อจอ ─────────────

export function screenReport(args: { stats: StatRow[]; screens: ReportScreen[]; range: Range; holidays: string[]; nowMs: number; dataFrom?: string | null; firstByScreen?: Record<number, string> }): ScreenRow[] {
  const { stats, screens, range, nowMs } = args;
  const holidays = new Set(args.holidays);
  const days = listDays(range);
  const todayTh = new Date(nowMs + TH_OFFSET_MS).toISOString().slice(0, 10);
  const before = (d: string, screenId: number) => { const f = args.firstByScreen?.[screenId] ?? args.dataFrom; return !!f && d < f; }; // ก่อนจอนี้เริ่มเก็บข้อมูล = ยังไม่มีข้อมูล ไม่ตัดสิน
  /** ชั่วโมงนี้ยังไม่ตัดสิน (ยังไม่จบ หรือจบไม่ถึง 10 นาที) */
  const pending = (day: string, hour: number) => Date.parse(`${day}T00:00:00Z`) - TH_OFFSET_MS + (hour + 1) * 3600_000 > nowMs - PENDING_MS;

  type Cell = { media: number; bcast: number; guest: number; idle: number; plays: number };
  const byScreen = new Map<number, Map<string, Cell>>();
  const perMedia = new Map<number, Map<string, { plays: number; seconds: number }>>();
  for (const s of stats) {
    if (s.day < range.from || s.day > range.to) continue;
    let m = byScreen.get(s.screenId);
    if (!m) { m = new Map(); byScreen.set(s.screenId, m); }
    const k = `${s.day}|${s.hour}`;
    const c = m.get(k) ?? { media: 0, bcast: 0, guest: 0, idle: 0, plays: 0 };
    c[s.kind] += s.seconds;
    if (s.kind === "media" || s.kind === "bcast") {
      c.plays += s.plays;
      let pm = perMedia.get(s.screenId);
      if (!pm) { pm = new Map(); perMedia.set(s.screenId, pm); }
      const key = `${s.kind}:${s.refId}`;
      const v = pm.get(key) ?? { plays: 0, seconds: 0 };
      v.plays += s.plays; v.seconds += s.seconds;
      pm.set(key, v);
    }
    m.set(k, c);
  }

  return screens.map((scr): ScreenRow => {
    const elapsedDays = days.filter((d) => d <= todayTh && !before(d, scr.id)).length;
    const m = byScreen.get(scr.id) ?? new Map<string, Cell>();
    const cells: Record<string, CellKind[]> = {};
    const gaps: Gap[] = [];
    let onlineSec = 0, expMin = 0, coveredSec = 0, plays = 0;
    for (const day of days) {
      const row: CellKind[] = [];
      const judged: { hour: number; kind: CellKind; exp: number }[] = [];
      let dayHasPending = false;
      for (let h = 0; h < 24; h++) {
        const c = m.get(`${day}|${h}`);
        const on = c ? c.media + c.bcast + c.guest + c.idle : 0;
        const playing = c ? c.media + c.bcast + c.guest : 0;
        const exp = expectedMinutes(scr.hours, day, h, holidays);
        const wait = pending(day, h) || before(day, scr.id);
        onlineSec += on;
        plays += c?.plays ?? 0;
        let kind: CellKind;
        if (on === 0) kind = exp > 0 && !wait ? "down" : "closed";
        else if (c && c.idle > 0 && c.idle >= c.media + c.bcast) kind = "idle";
        else if (playing > 0) kind = playing < 1200 ? "l1" : playing <= 2400 ? "l2" : "l3";
        else kind = "on";
        row.push(kind);
        if (exp > 0) {
          if (wait) { dayHasPending = true; continue; }
          expMin += exp;
          coveredSec += Math.min(on, exp * 60);
          judged.push({ hour: h, kind, exp });
        }
      }
      cells[day] = row;
      if (!before(day, scr.id)) gaps.push(...dayGaps(day, judged, scr.hours, dayHasPending));
    }
    const pm = perMedia.get(scr.id) ?? new Map();
    const pct = expMin > 0 ? Math.min(1, coveredSec / (expMin * 60)) : null;
    const status: Status = onlineSec === 0 ? "none" : (pct !== null && pct < 0.9) || gaps.length > 0 ? "part" : "ok";
    return {
      id: scr.id, name: scr.name, siteName: scr.siteName,
      onlineSecPerDay: elapsedDays > 0 ? onlineSec / elapsedDays : null,
      expectedMinPerDay: elapsedDays > 0 ? expMin / elapsedDays : null,
      pct, plays, status, cells, gaps,
      perMedia: [...pm.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.plays - a.plays || b.seconds - a.seconds),
    };
  });
}

/** รวมชั่วโมงที่ควรเปิดซึ่งเป็น down/idle ติดกันเป็นช่วง · ทั้งวันเป็นชนิดเดียวกัน (และวันนั้นตัดสินครบแล้ว) = "allday" */
function dayGaps(day: string, judged: { hour: number; kind: CellKind; exp: number }[], h: Hours, dayHasPending: boolean): Gap[] {
  if (judged.length === 0) return [];
  const bad = (k: CellKind): k is "down" | "idle" => k === "down" || k === "idle";
  if (!dayHasPending && bad(judged[0].kind) && judged.every((j) => j.kind === judged[0].kind)) {
    return [{ day, from: "allday", to: null, kind: judged[0].kind as "down" | "idle" }];
  }
  const out: Gap[] = [];
  const open = hm(h.open), close = hm(h.close);
  let i = 0;
  while (i < judged.length) {
    const k = judged[i].kind;
    if (!bad(k)) { i++; continue; }
    let j = i;
    while (j + 1 < judged.length && judged[j + 1].kind === k && judged[j + 1].hour === judged[j].hour + 1) j++;
    out.push({ day, from: fmtHm(Math.max(open, judged[i].hour * 60)), to: fmtHm(Math.min(close, judged[j].hour * 60 + 60)), kind: k });
    i = j + 1;
  }
  return out;
}
