// ตรรกะ pure ของจอประชาสัมพันธ์ (Digital Signage) — คัดสื่อต่อจอ, สถานะจอ, ความครอบคลุมรายสัปดาห์
// ห้าม import server-only/prisma/next ที่นี่ เพื่อให้เทสต์ได้ตรงๆ
// เวลาไทยแปลงด้วย Intl (Asia/Bangkok, UTC+7 ไม่มี DST) ไม่พึ่ง process.env.TZ

export type Orientation = "land" | "port_right" | "port_left";
export type ScreenStatus = "alert" | "on" | "guest" | "down" | "box" | "empty" | "off";
export type MediaLite = {
  id: number; kind: "file" | "web" | "text"; hasLand: boolean; hasPort: boolean;
  startsOn: string; endsOn: string | null; targetMode: "all" | "sites" | "screens";
  siteIds: number[]; screenIds: number[]; sortOrder: number;
};
export type Hours = { open: string; close: string; days: number[] }; // days 0=อาทิตย์

/** จอถือว่า "เห็นล่าสุดใหม่" เมื่อ heartbeat (ทุก 10 นาที) ไม่เก่ากว่านี้ — ตรงกับ "หลุด = เลยเวลาเปิด 30 นาที" */
export const SCREEN_FRESH_MINUTES = 30;

const THAI_OFFSET_MS = 7 * 3600_000;
const THAI_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short",
});
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function thParts(d: Date) {
  const p: Record<string, string> = {};
  for (const x of THAI_FMT.formatToParts(d)) p[x.type] = x.value;
  return {
    key: `${p.year}-${p.month}-${p.day}`, // รูปแบบเดียวกับ thDateKey ใน business-hours.ts
    minutes: Number(p.hour) * 60 + Number(p.minute),
    day: WEEKDAYS.indexOf(p.weekday),
  };
}

export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

export function isPortrait(o: Orientation): boolean {
  return o !== "land";
}

/**
 * ไฟล์แนวเดียวเล่นบนจออีกแนว (เมื่อ letterbox = true) วาดแบบไหน — ตั้งต่อสื่อ (คอลัมน์ signage_media.cross_fit)
 * contain = ย่อพอดีจอ มีขอบดำ (ค่าเดิม) · cw/ccw = หมุน 90° ตามเข็ม/ทวนเข็มให้เต็มจอ (ภาพตะแคง) · cover = ขยายเต็มจอ ตัดส่วนเกิน
 */
export const CROSS_FITS = ["contain", "cw", "ccw", "cover"] as const;
export type CrossFit = (typeof CROSS_FITS)[number];
export function isCrossFit(v: unknown): v is CrossFit {
  return typeof v === "string" && (CROSS_FITS as readonly string[]).includes(v);
}

type ScreenLite = { id: number; siteId: number; orientation: Orientation };

/** กติกา "สื่อนี้ขึ้นจอนี้ได้ไหม" (เป้าหมาย + แนวภาพ ไม่รวมวันที่) — ใช้ร่วมกันของ mediaForScreen และ weekCoverage */
export function targetsScreen(m: MediaLite, screen: ScreenLite): boolean {
  if (m.kind === "file" && !(isPortrait(screen.orientation) ? m.hasPort : m.hasLand)) return false;
  if (m.targetMode === "sites") return m.siteIds.includes(screen.siteId);
  if (m.targetMode === "screens") return m.screenIds.includes(screen.id);
  return true;
}

export function mediaForScreen(media: MediaLite[], screen: ScreenLite, todayISO: string): MediaLite[] {
  return media
    .filter((m) => m.startsOn <= todayISO && (m.endsOn === null || m.endsOn >= todayISO) && targetsScreen(m, screen))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

export function isOpenNow(h: Hours, now: Date, holidays: ReadonlySet<string>): boolean {
  const t = thParts(now);
  if (holidays.has(t.key) || !h.days.includes(t.day)) return false;
  return t.minutes >= hmToMinutes(h.open) && t.minutes < hmToMinutes(h.close);
}

/**
 * ลำดับความสำคัญ: alert (ประกาศด่วน + จอยังส่งสัญญาณ แม้นอกเวลา) → off (นอกเวลา) → guest → down/box → empty → on
 * guest ต้องเห็นจอ (heartbeat ใหม่) เท่านั้น — จอโหมดแขกที่ heartbeat เก่า/ไม่เคยเห็น ยังเป็น down/box
 * เพราะไม่ได้แสดงอะไรอยู่ และ IT ต้องเห็นว่าจอหลุด
 */
export function screenStatus(args: {
  hours: Hours; now: Date; holidays: ReadonlySet<string>; lastSeenAt: Date | null;
  needsBox: boolean; mediaCount: number; inGuest: boolean;
  /** มีประกาศด่วนที่มีผลกับจอนี้ตอนนี้ */
  inBroadcast?: boolean;
}): ScreenStatus {
  const { hours, now, holidays, lastSeenAt, needsBox, mediaCount, inGuest, inBroadcast } = args;
  const fresh = lastSeenAt !== null && now.getTime() - lastSeenAt.getTime() <= SCREEN_FRESH_MINUTES * 60_000;
  if (inBroadcast && fresh) return "alert";
  if (!isOpenNow(hours, now, holidays)) return "off";
  if (fresh) {
    if (inGuest) return "guest";
    return mediaCount === 0 ? "empty" : "on";
  }
  // ยังไม่ fresh: ให้เวลาจอเริ่มทำงานหลังเปิดไม่เกิน SCREEN_FRESH_MINUTES ก่อนนับว่าหลุด
  const sinceOpen = thParts(now).minutes - hmToMinutes(hours.open);
  if (sinceOpen < SCREEN_FRESH_MINUTES) return "off";
  return needsBox ? "box" : "down";
}

/** ข้อความรายงานจากแอป Android — เริ่มเองได้ถ้าเป็นหน้าแรกของทีวี หรือมีสิทธิ์แสดงทับ (ระวัง "=ไม่มี" มี "มี" อยู่ข้างใน จึงจับทั้งโทเคน) */
export function canAutoStart(text: string | null): boolean {
  if (!text) return false;
  return text.includes("หน้าแรกของทีวี=ใช่") || text.includes("สิทธิ์แสดงทับ=มี");
}

function addDaysISO(iso: string, n: number): string {
  const [y, mo, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * จำนวนสื่อที่ขึ้นสาขานี้ในแต่ละสัปดาห์ (7 วันนับจากวันแรกที่ส่งมา): สื่อต้องมีผลอย่างน้อย 1 วันในสัปดาห์นั้น
 * และขึ้นได้อย่างน้อย 1 จอของสาขา (เป้าหมาย + แนวภาพ แบบเดียวกับ mediaForScreen)
 * ถ้าสาขาไม่มีจอใน `screens` ให้ถอยเป็นเช็กเป้าหมายอย่างเดียว (all / sites ที่มีสาขานี้) ไม่สนแนวภาพ
 */
export function weekCoverage(
  media: MediaLite[], siteId: number, weekStartsISO: string[], screens: ScreenLite[],
): number[] {
  const siteScreens = screens.filter((s) => s.siteId === siteId);
  const reaches = (m: MediaLite) =>
    siteScreens.length > 0
      ? siteScreens.some((s) => targetsScreen(m, s))
      : m.targetMode === "all" || (m.targetMode === "sites" && m.siteIds.includes(siteId));
  return weekStartsISO.map((start) => {
    const end = addDaysISO(start, 6);
    return media.filter((m) => m.startsOn <= end && (m.endsOn === null || m.endsOn >= start) && reaches(m)).length;
  });
}

export function overrideEndsAt(choice: "30" | "120" | "eod" | "manual", now: Date, h: Hours): Date | null {
  if (choice === "manual") return null;
  if (choice === "eod") {
    const [y, mo, d] = thParts(now).key.split("-").map(Number);
    return new Date(Date.UTC(y, mo - 1, d) + hmToMinutes(h.close) * 60_000 - THAI_OFFSET_MS);
  }
  return new Date(now.getTime() + Number(choice) * 60_000);
}
