// ตรรกะ pure ของผังออกอากาศแบบผสม A+B (docs/mockups/signage-calendar-ab.src.html — ผู้ใช้อนุมัติ 2569-10-28)
// แท็บรายสัปดาห์ = จอ × 7 วัน ช่องละรายการที่จอนั้นเล่นวันนั้น · แท็บปฏิทินเดือน = แถบสื่อพาดข้ามวัน
// กติกา "สื่อขึ้นจอไหน" ใช้ targetsScreen ตัวเดียวกับ manifest · กติกาเวลาฉายตาม playableNow (สื่อตั้งเวลาเล่นแทนสื่อทั่วไปในช่วงของมัน)
import { type Hours, type MediaLite, targetsScreen } from "./signage.pure";
import { type Schedule, type ScheduleRule, dowOf } from "./schedule.pure";

type ScreenLite = { id: number; siteId: number; orientation: "land" | "port_right" | "port_left" };
export type PlanMedia = MediaLite & { schedule: Schedule | null };

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function mondayOf(iso: string): string {
  return addDays(iso, -((dowOf(iso) + 6) % 7));
}
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** กฎเวลาฉายที่ตรงวันนี้ (กฎรายวันในสัปดาห์ หรือกฎเฉพาะวันที่) */
export function rulesOnDay(s: Schedule | null, dayKey: string): ScheduleRule[] {
  if (!s) return [];
  const dow = dowOf(dayKey);
  return s.filter((r) => (r.date !== undefined ? r.date === dayKey : (r.days ?? []).includes(dow)));
}

const live = (m: { startsOn: string; endsOn: string | null }, d: string) => m.startsOn <= d && (m.endsOn === null || m.endsOn >= d);

/** สื่อขึ้นจอนี้ในวันนี้ไหม: ช่วงวัน + เป้าหมาย/แนวภาพ + (สื่อตั้งเวลา) มีกฎตรงวัน */
export function playsOn(m: PlanMedia, screen: ScreenLite, dayKey: string): boolean {
  if (!live(m, dayKey) || !targetsScreen(m, screen)) return false;
  return !m.schedule || rulesOnDay(m.schedule, dayKey).length > 0;
}

export type DayState = "open" | "closed" | "holiday";
export function dayState(hours: Hours, dayKey: string, holidays: ReadonlySet<string>): DayState {
  if (holidays.has(dayKey)) return "holiday";
  return hours.days.includes(dowOf(dayKey)) ? "open" : "closed";
}

export type CellItem = { id: number; timed: boolean; label: string };
/**
 * รายการในช่องของจอหนึ่งวัน — สื่อตั้งเวลาก่อน (เรียงตามเวลาเริ่ม) ตามด้วยสื่อทั่วไป (ตามลำดับการเล่น)
 * ป้าย: สื่อตั้งเวลา = "09:00–12:00, 14:00–15:00" · สื่อทั่วไป = "ทั้งวัน" หรือ "เวลาที่เหลือ" (มีสื่อตั้งเวลาในวันนั้น)
 * `media` ต้องเรียงตามลำดับการเล่นมาแล้ว
 */
export function cellItems(media: PlanMedia[], screen: ScreenLite, dayKey: string): CellItem[] {
  const on = media.filter((m) => playsOn(m, screen, dayKey));
  const timed = on
    .filter((m) => m.schedule)
    .map((m) => ({ m, rs: [...rulesOnDay(m.schedule, dayKey)].sort((a, b) => a.from.localeCompare(b.from)) }))
    .sort((a, b) => a.rs[0].from.localeCompare(b.rs[0].from));
  const general = on.filter((m) => !m.schedule);
  return [
    ...timed.map(({ m, rs }) => ({ id: m.id, timed: true, label: rs.map((r) => `${r.from}–${r.to}`).join(", ") })),
    ...general.map((m) => ({ id: m.id, timed: false, label: timed.length ? "เวลาที่เหลือ" : "ทั้งวัน" })),
  ];
}

/** สัปดาห์ (จันทร์–อาทิตย์) ที่ปฏิทินเดือนแสดง: เริ่มสัปดาห์ที่มีวันที่ 1 จบสัปดาห์ที่มีวันสุดท้ายของเดือน */
export function monthWeeks(year: number, month0: number): string[][] {
  const first = `${year}-${String(month0 + 1).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(year, month0 + 1, 0)).toISOString().slice(0, 10);
  const weeks: string[][] = [];
  for (let mon = mondayOf(first); mon <= last; mon = addDays(mon, 7)) weeks.push(weekDays(mon));
  return weeks;
}

export type WeekBar = { id: number; a: number; b: number; cutLeft: boolean; cutRight: boolean };
/** แถบของสื่อที่มีช่วงทับสัปดาห์นี้ (a..b = คอลัมน์ 0–6) ตามลำดับที่ส่งมา */
export function weekBars(media: { id: number; startsOn: string; endsOn: string | null }[], week: string[]): WeekBar[] {
  const [s, e] = [week[0], week[6]];
  return media
    .filter((m) => m.startsOn <= e && (m.endsOn === null || m.endsOn >= s))
    .map((m) => ({
      id: m.id,
      a: m.startsOn < s ? 0 : week.indexOf(m.startsOn),
      b: m.endsOn === null || m.endsOn > e ? 6 : week.indexOf(m.endsOn),
      cutLeft: m.startsOn < s, cutRight: m.endsOn === null || m.endsOn > e,
    }));
}

/** ป้ายวันของกฎต่อวันในสัปดาห์ จ.→อา. สำหรับแผงควบคุม: [วัน, "09:00–12:00, …" | null] */
export function weekRuleRows(s: Schedule | null): { day: number; times: string | null }[] {
  return [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const rs = (s ?? []).filter((r) => r.date === undefined && (r.days ?? []).includes(day)).sort((a, b) => a.from.localeCompare(b.from));
    return { day, times: rs.length ? rs.map((r) => `${r.from}–${r.to}`).join(", ") : null };
  });
}
