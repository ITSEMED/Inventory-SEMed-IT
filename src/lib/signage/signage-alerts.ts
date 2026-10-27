// หมวดแจ้งเตือน screenOffline (หมวดที่ 47) — จอประชาสัมพันธ์ที่หลุดในเวลาเปิด · ฟังก์ชันล้วน ไม่แตะฐานข้อมูล
//   down = ไม่ส่งสัญญาณเกิน SCREEN_FRESH_MINUTES หลังเวลาเปิด (screenStatus ใน signage.pure.ts)
//   box  = เหมือน down แต่จอนี้เคยเปิดหน้าเล่นช้าทุกเช้า (needsBox) → ควรเปลี่ยนไปใช้กล่อง Android
// นอกเวลาเปิด/ปิดวันหยุด (off) ไม่เตือน
import { type Hours, screenStatus } from "./signage.pure";
import { resolveHours } from "./signage-server.pure";

export type SignageAlertScreen = {
  id: number; name: string; siteId: number; siteName: string;
  lastSeenAt: Date | null; needsBox: boolean; hoursOverride: unknown;
};
export type SignageAlertItem = { entityId: number; conditionParts: string; name: string; sub: string; href: string; days: null };

function silentFor(minutes: number): string {
  if (minutes >= 2880) return `${Math.floor(minutes / 1440)} วัน`;
  if (minutes >= 120) return `${Math.floor(minutes / 60)} ชั่วโมง`;
  return `${minutes} นาที`;
}

export function buildSignageAlerts(
  screens: SignageAlertScreen[],
  nowMs: number,
  hoursBySite: ReadonlyMap<number, { open: string; close: string; days: number[] }>,
  holidays: ReadonlySet<string>,
): { screenOffline: SignageAlertItem[] } {
  const now = new Date(nowMs);
  const screenOffline: SignageAlertItem[] = [];
  for (const s of screens) {
    const hours: Hours = resolveHours(s.hoursOverride, hoursBySite.get(s.siteId));
    // mediaCount/inGuest ไม่มีผลกับ down/box (ตัดสินก่อนถึงขั้นนั้น) — ใส่ค่ากลางๆ
    const status = screenStatus({ hours, now, holidays, lastSeenAt: s.lastSeenAt, needsBox: s.needsBox, mediaCount: 1, inGuest: false });
    if (status !== "down" && status !== "box") continue;
    const detail = status === "box"
      ? "ควรใช้กล่อง Android"
      : s.lastSeenAt
        ? `ขาดสัญญาณ ${silentFor(Math.floor((nowMs - s.lastSeenAt.getTime()) / 60_000))}`
        : "ขาดสัญญาณ (ยังไม่เคยเชื่อมต่อ)";
    screenOffline.push({
      entityId: s.id,
      // เปลี่ยนสถานะ (down↔box) หรือเห็นสัญญาณครั้งใหม่แล้วหลุดอีก = เหตุใหม่
      conditionParts: `${status}:${s.lastSeenAt ? s.lastSeenAt.toISOString().slice(0, 10) : "never"}`,
      name: s.name, sub: `${s.siteName} · ${detail}`, href: "/signage", days: null,
    });
  }
  return { screenOffline };
}
