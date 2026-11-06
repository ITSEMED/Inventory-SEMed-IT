import "server-only";
import type { AlertItem } from "@/lib/alerts";
import { loadOnboardingRows } from "./load";
import { startDateText } from "./progress.pure";

/**
 * หมวดแจ้งเตือน onboardingNotReady — พนักงานใหม่ที่อีก ≤ 3 วันจะเริ่มงาน (หรือเริ่มไปแล้ว) แต่ยังเตรียมไม่ครบ
 * กติกาอยู่ที่ onboardingProgress().warn ที่เดียว · conditionParts = ขั้นที่ยังค้าง → ทำเพิ่มทีละขั้น ack เดิมหมดผลเอง
 */
export async function loadOnboardingAlerts(): Promise<AlertItem[]> {
  const rows = await loadOnboardingRows();
  return rows.filter((r) => r.progress.warn).map((r) => {
    const left = r.progress.steps.filter((s) => !s.done);
    return {
      entityId: r.employeeId,
      conditionParts: left.map((s) => s.key).join(","),
      name: `${r.name} · ${startDateText(r.progress.daysToStart)}`,
      sub: `ยังค้าง ${left.length} ขั้น: ${left.map((s) => s.title).join(", ")}`,
      href: "/settings?tab=emp", days: r.progress.daysToStart,
    };
  });
}
