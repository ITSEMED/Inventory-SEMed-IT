// ตรรกะ pure ของหน้าหลังบ้าน /signage (แบบ C "ผังออกอากาศ + ผนังจอ") — ตำแหน่งแถบในผัง, ป้ายวันที่ไทย,
// ป้ายเวลาเปิด, นับจอที่สื่อจะขึ้น, แปลง JSON ที่จอส่งมา · ห้าม import server-only/prisma/next ที่นี่
// วันที่ทั้งหมดเป็นข้อความ yyyy-mm-dd (วันไทยอยู่แล้ว) จึงคิดด้วย UTC ได้ ไม่พึ่ง TZ ของเครื่อง

import { type Hours, type MediaLite, type Orientation, type ScreenStatus, canAutoStart, isPortrait } from "./signage.pure";
import type { FileMeta } from "./signage-validate";

export const STATUS_ORDER: ScreenStatus[] = ["alert", "on", "guest", "down", "box", "empty", "off"];
export const STATUS_LABEL: Record<ScreenStatus, string> = {
  alert: "ประกาศด่วน", on: "เล่นอยู่", guest: "โหมดแขก", down: "หลุดในเวลาเปิด", box: "ควรใช้กล่อง", empty: "ไม่มีสื่อให้เล่น", off: "ปิดตามเวลา",
};
/** สีของจุดสถานะ (ตัวแปรของธีม) — มีข้อความกำกับเสมอ */
export const STATUS_TONE: Record<ScreenStatus, string> = {
  alert: "var(--nx-crit)", on: "var(--nx-ok)", guest: "var(--nx-info)", down: "var(--nx-crit)", box: "var(--nx-warn)", empty: "var(--nx-warn)", off: "var(--nx-muted)",
};

const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_DAY = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split("-").map(Number);
  return [y, m, d];
}
function utc(iso: string): number {
  const [y, m, d] = parts(iso);
  return Date.UTC(y, m - 1, d);
}
export function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((utc(toISO) - utc(fromISO)) / 86_400_000);
}
/** วันในสัปดาห์ 0=อา ของวันที่ ISO */
export function weekdayOf(iso: string): number {
  return new Date(utc(iso)).getUTCDay();
}

/** "6 ต.ค." */
export function thShortDate(iso: string): string {
  const [, m, d] = parts(iso);
  return `${d} ${TH_MONTH[m - 1]}`;
}
/** "จ. 27 ต.ค." */
export function thDayDate(iso: string): string {
  return `${TH_DAY[weekdayOf(iso)]} ${thShortDate(iso)}`;
}
/** "ต.ค. 2569" */
export function thMonthYear(iso: string): string {
  const [y, m] = parts(iso);
  return `${TH_MONTH[m - 1]} ${y + 543}`;
}
/** ช่วงวันที่แบบในผัง: "15 – 31 ต.ค. 69" · "20 ต.ค. – 9 พ.ย. 69" · ไม่มีวันจบ = "ตั้งแต่ 3 พ.ย. 69 · ไม่มีวันหมดอายุ" */
export function thRange(startISO: string, endISO: string | null): string {
  const [ys, ms, ds] = parts(startISO);
  const yy = (y: number) => String((y + 543) % 100).padStart(2, "0");
  if (!endISO) return `ตั้งแต่ ${ds} ${TH_MONTH[ms - 1]} ${yy(ys)} · ไม่มีวันหมดอายุ`;
  const [ye, me, de] = parts(endISO);
  if (ys === ye && ms === me) return `${ds} – ${de} ${TH_MONTH[me - 1]} ${yy(ye)}`;
  if (ys === ye) return `${ds} ${TH_MONTH[ms - 1]} – ${de} ${TH_MONTH[me - 1]} ${yy(ye)}`;
  return `${ds} ${TH_MONTH[ms - 1]} ${yy(ys)} – ${de} ${TH_MONTH[me - 1]} ${yy(ye)}`;
}

/** ป้ายหัวสัปดาห์ของผัง: สัปดาห์แรกและสัปดาห์ที่ขึ้นเดือนใหม่มีชื่อเดือน (`mo`) ที่เหลือเป็นเลขวัน */
export function weekLabels(weekStarts: string[]): { short: string; full: string; mo: boolean }[] {
  return weekStarts.map((w, i) => {
    const mo = i === 0 || parts(w)[1] !== parts(weekStarts[i - 1])[1];
    return { short: mo ? thShortDate(w) : String(parts(w)[2]), full: thShortDate(w), mo };
  });
}

/** ตำแหน่ง (หน่วยสัปดาห์ นับจากต้นผัง) ของวันที่ — วันนี้ใช้วาดเส้น "วันนี้" */
export function weekPos(iso: string, ws0: string): number {
  return daysBetween(ws0, iso) / 7;
}
/** ช่วงของแถบสื่อในผัง [a, b) หน่วยสัปดาห์ — endsOn รวมวันนั้นด้วย · ไม่มีวันจบ = ยาวถึงขอบขวา (openEnd) */
export function barRange(startsOn: string, endsOn: string | null, ws0: string, weeks: number): { a: number; b: number; openEnd: boolean; visible: boolean } {
  const a = weekPos(startsOn, ws0);
  const b = endsOn ? weekPos(addDaysISO(endsOn, 1), ws0) : weeks;
  const openEnd = !endsOn || b > weeks;
  return { a, b, openEnd, visible: b > 0 && a < weeks };
}
/** % ตามแนวนอนของผัง (ตัดขอบ 0..weeks) */
export function pct(w: number, weeks: number): string {
  return `${((Math.max(0, Math.min(weeks, w)) / weeks) * 100).toFixed(3)}%`;
}

/** ชื่อสาขาแบบสั้นสำหรับชิป/แถวความครอบคลุม — "คลินิกสาขาโรจนะ" → "โรจนะ" */
export function shortBranch(name: string): string {
  const n = name.trim();
  if (n.startsWith("โรงพยาบาล")) return "โรงพยาบาล";
  if (n.startsWith("โรงเรียน")) return "โรงเรียน";
  if (n.startsWith("คลินิกสาขา")) {
    const rest = n.slice("คลินิกสาขา".length).trim();
    return rest.replace(/^เดอะไนน์เซ็นเตอร์/, "") || rest;
  }
  return n;
}

/** "07:30–16:00 · จ.–ส." · ทุกวัน · ช่วงติดกัน (จ.–ศ.) · ไม่ติดกันเรียงทีละวัน */
export function hoursLabel(h: Hours): string {
  return `${h.open}–${h.close} · ${daysLabel(h.days)}`;
}
export function daysLabel(days: number[]): string {
  const set = [...new Set(days)].filter((d) => d >= 0 && d <= 6);
  if (set.length === 7) return "ทุกวัน";
  if (set.length === 0) return "ไม่เปิด";
  // เรียงแบบสัปดาห์ไทย จันทร์ก่อน (อาทิตย์ท้าย)
  const order = set.map((d) => (d + 6) % 7).sort((a, b) => a - b);
  const contiguous = order.every((v, i) => i === 0 || v === order[i - 1] + 1);
  const label = (o: number) => TH_DAY[(o + 1) % 7];
  if (contiguous && order.length > 2) return `${label(order[0])}–${label(order[order.length - 1])}`;
  return order.map(label).join(" ");
}

/** ปุ่มวันในฟอร์มเวลาเปิด เรียง จ.→อา. (ค่า = เลขวันแบบ 0=อา) */
export const WEEK_BUTTONS: { day: number; label: string }[] = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ day: d, label: TH_DAY[d] }));

type MediaLikeRow = {
  id: number; kind: "file" | "web" | "text"; landPath: string | null; portPath: string | null; letterbox?: boolean;
  startsOn: string; endsOn: string | null; targetMode: "all" | "sites" | "screens";
  siteIds: number[]; screenIds: number[]; sortOrder: number;
};
export function toLite(m: MediaLikeRow): MediaLite {
  const web = m.kind !== "file"; // เว็บ/สไลด์ข้อความขึ้นได้ทุกแนว
  return {
    id: m.id, kind: m.kind,
    hasLand: web || m.landPath !== null || (!!m.letterbox && m.portPath !== null),
    hasPort: web || m.portPath !== null || (!!m.letterbox && m.landPath !== null),
    startsOn: m.startsOn, endsOn: m.endsOn, targetMode: m.targetMode, siteIds: m.siteIds, screenIds: m.screenIds, sortOrder: m.sortOrder,
  };
}

type ScreenLite = { id: number; siteId: number; orientation: Orientation };
/** จอในปลายทาง (ไม่สนแนวภาพ) — ใช้ทั้งหน้าต่างรายละเอียดสื่อและผลก่อนกดของหน้าต่างลงสื่อ */
export function targetScreens<S extends ScreenLite>(
  t: { targetMode: "all" | "sites" | "screens"; siteIds: number[]; screenIds: number[] }, screens: S[],
): S[] {
  if (t.targetMode === "sites") return screens.filter((s) => t.siteIds.includes(s.siteId));
  if (t.targetMode === "screens") return screens.filter((s) => t.screenIds.includes(s.id));
  return screens;
}
/** สื่อจะขึ้นกี่จอ และข้ามกี่จอเพราะไม่มีไฟล์แนวนั้น (กติกาเดียวกับ mediaForScreen) */
export function playCount(
  t: { kind: "file" | "web" | "text"; hasLand: boolean; hasPort: boolean; targetMode: "all" | "sites" | "screens"; siteIds: number[]; screenIds: number[] },
  screens: ScreenLite[],
): { total: number; plays: number; land: number; port: number; skipLand: number; skipPort: number } {
  const tg = targetScreens(t, screens);
  const port = tg.filter((s) => isPortrait(s.orientation)).length;
  const land = tg.length - port;
  const web = t.kind !== "file";
  const skipLand = web || t.hasLand ? 0 : land;
  const skipPort = web || t.hasPort ? 0 : port;
  return { total: tg.length, plays: tg.length - skipLand - skipPort, land, port, skipLand, skipPort };
}

/** meta ไฟล์ที่เก็บเป็น JSON — อ่านแบบระวัง (ข้อมูลเก่า/ผิดรูปคืน null) */
export function parseMeta(x: unknown): FileMeta | null {
  if (!x || typeof x !== "object") return null;
  const m = x as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const width = num(m.width), height = num(m.height), bytes = num(m.bytes);
  if (width === null || height === null || bytes === null || typeof m.mime !== "string") return null;
  return { width, height, bytes, durationSec: num(m.durationSec), mime: m.mime };
}
/** "1920×1080 · 10 วิ · 6.2 MB" */
export function metaLabel(m: FileMeta): string {
  const bits = [`${m.width}×${m.height}`];
  if (m.mime.startsWith("video/") && m.durationSec) bits.push(durationLabel(Math.round(m.durationSec)));
  bits.push(mbLabel(m.bytes));
  return bits.join(" · ");
}
export function mbLabel(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
/** "10 วิ" · "3:02 นาที" */
export function durationLabel(sec: number): string {
  if (sec < 60) return `${sec} วิ`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} นาที`;
}

/** ข้อมูลที่แอป/หน้าเล่นส่งมากับ beat — `{ appVersion, device, autoStart, bootLog }` อ่านแบบระวัง */
export function parseInfo(x: unknown): { appVersion: string | null; device: string | null; autoStart: string | null } {
  const o = x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : null);
  return { appVersion: str(o.appVersion), device: str(o.device), autoStart: str(o.autoStart) };
}

/** คำใบ้จากรายงาน autoStart ของแอปทีวี (null = ไม่มีรายงาน เช่นจอที่เปิดผ่านเบราว์เซอร์) */
export function canAutoStartLabel(autoStart: string | null): string | null {
  if (!autoStart) return null;
  return canAutoStart(autoStart)
    ? "เปิดหน้าเล่นเองได้เมื่อเปิดทีวี"
    : "ยังเปิดหน้าเล่นเองไม่ได้เมื่อเปิดทีวี — ตั้งแอปเป็นหน้าแรก หรือเปิดสิทธิ์ \"แสดงทับแอปอื่น\"";
}

/** ตัวเลือก "หมดอายุ" ของหน้าต่างลงสื่อ → endsOn (รวมวันนั้น) */
export type EndChoice = "1w" | "2w" | "eom" | "none";
export function endFor(startISO: string, c: EndChoice): string | null {
  if (c === "none") return null;
  if (c === "1w") return addDaysISO(startISO, 6);
  if (c === "2w") return addDaysISO(startISO, 13);
  const [y, m] = parts(startISO);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // วันสุดท้ายของเดือน
}

/** สาขาที่สื่อช่วงนี้จะเติมช่องว่างได้ (มีสัปดาห์ในช่วงที่ coverage = 0) */
export function gapFill(
  branches: { id: number; coverage: number[] }[], siteIds: number[], startISO: string, endISO: string | null, weekStarts: string[],
): number[] {
  const out: number[] = [];
  for (const b of branches) {
    if (!siteIds.includes(b.id)) continue;
    const hit = weekStarts.some((w, j) => {
      const wEnd = addDaysISO(w, 6);
      return startISO <= wEnd && (endISO === null || endISO >= w) && (b.coverage[j] ?? 0) === 0;
    });
    if (hit) out.push(b.id);
  }
  return out;
}

/** สัปดาห์แรกตั้งแต่สัปดาห์ `fromIdx` ที่สาขาไม่มีสื่อ (-1 = ไม่มีช่องว่าง) */
export function firstGap(coverage: number[], fromIdx: number): number {
  for (let j = Math.max(0, fromIdx); j < coverage.length; j++) if (coverage[j] === 0) return j;
  return -1;
}
