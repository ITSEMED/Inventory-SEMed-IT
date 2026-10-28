// ข้อความในรายงานการออกอากาศ (ชุด C) — ใช้ร่วมกันทั้งหน้า /signage/report, PDF และ Excel · pure
import type { Gap, MediaRow, ScreenRow, Status } from "./play-report.pure";

const dm = new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short" });
const dmy = new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const wd = new Intl.DateTimeFormat("th-TH", { timeZone: "UTC", weekday: "short" });
const d0 = (iso: string) => new Date(`${iso}T00:00:00Z`);

export const nf = new Intl.NumberFormat("th-TH");
export const dayLabel = (iso: string) => dm.format(d0(iso));
export const fullDayLabel = (iso: string) => dmy.format(d0(iso));
export const weekdayLabel = (iso: string) => wd.format(d0(iso));

export function rangeLabel(r: { from: string; to: string }): string {
  return r.from === r.to ? dmy.format(d0(r.from)) : `${dm.format(d0(r.from))} – ${dmy.format(d0(r.to))}`;
}

/** วินาที → "3 ชม. 20 น." · "45 นาที" · "<1 นาที" · 0 = "0 นาที" */
export function durLabel(sec: number): string {
  if (sec <= 0) return "0 นาที";
  const m = Math.round(sec / 60);
  if (m < 1) return "<1 นาที";
  if (m < 60) return `${m} นาที`;
  return `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} น.` : ""}`;
}

/** วินาที (หรือ null) → ชั่วโมงทศนิยม 1 ตำแหน่ง · null = "—" */
export const hours1 = (sec: number | null) => (sec === null ? "—" : (sec / 3600).toFixed(1));

export const MEDIA_STATUS: Record<Status, string> = { ok: "เล่นครบทุกจอ", part: "ขาดบางจอ", none: "ไม่ได้เล่นเลย" };
export const SCREEN_STATUS: Record<Status, string> = { ok: "เปิดครบ ≥90%", part: "มีช่วงดับ/ว่าง", none: "ไม่ส่งยอดเลย" };

export function mediaPill(r: MediaRow): string {
  const got = r.targetIds.filter((id) => r.playedIds.includes(id)).length;
  if (r.status === "none") return `0/${r.targetIds.length} · ไม่ได้เล่นเลย`;
  if (r.status === "part") return `${got}/${r.targetIds.length} · ขาด ${r.targetIds.length - got} จอ`;
  return `${r.playedIds.length}/${Math.max(r.targetIds.length, r.playedIds.length)} · เล่นครบทุกจอ`;
}

export function screenPill(r: ScreenRow): string {
  if (r.status === "none") return "ไม่ส่งยอด";
  return r.pct === null ? "ไม่มีเวลาเปิดในช่วงนี้" : `${Math.round(r.pct * 100)}% ของเวลาเปิด`;
}

export function gapText(g: Gap): [string, string, string] {
  return [dayLabel(g.day), g.from === "allday" ? "ทั้งวัน" : `${g.from}–${g.to}`, g.kind === "down" ? "ไม่ส่งสัญญาณ" : "เปิดแต่ขึ้นจอพัก (ไม่มีสื่อเล่น)"];
}
