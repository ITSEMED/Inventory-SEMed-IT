import "server-only";
import { prisma } from "@/lib/prisma";
import { daysUntil, formatDate } from "@/lib/utils";
import { drillAlertState, DRILL_INTERVAL_MONTHS } from "@/lib/backup-drill.pure";
import type { AlertItem } from "@/lib/alerts";

/**
 * หมวดแจ้งเตือน restoreDrillDue — ครบกำหนดซ้อมกู้คืน หรือยังไม่เคยซ้อมเลย (กติกาที่ drillAlertState)
 * มีได้แค่ 1 รายการ (entityId 1 = ทั้งระบบ) · conditionParts = วันครบกำหนด → บันทึกผลซ้อมแล้วกำหนดเลื่อน ack เดิมหมดผลเอง
 */
export async function loadRestoreDrillAlerts(now: Date): Promise<AlertItem[]> {
  const [dueRow, drillCount] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: "next_restore_drill_due" }, select: { value: true } }),
    prisma.backupRestoreDrill.count(),
  ]);
  const due = dueRow?.value && /^\d{4}-\d{2}-\d{2}$/.test(dueRow.value) ? dueRow.value : null;
  const state = drillAlertState(due, drillCount, due ? daysUntil(due, now) : null);
  if (!state) return [];
  if (state.kind === "never") {
    return [{
      entityId: 1, conditionParts: "never", days: null, href: "/settings/backup",
      name: "ยังไม่เคยซ้อมกู้คืนข้อมูล",
      sub: `ลองกู้ไฟล์สำรองลงที่ทดสอบแล้วบันทึกผล — ระบบจะตั้งรอบถัดไปทุก ${DRILL_INTERVAL_MONTHS} เดือน`,
    }];
  }
  const d = state.days ?? 0;
  return [{
    entityId: 1, conditionParts: due ?? "", days: d, href: "/settings/backup",
    name: d < 0 ? `เลยกำหนดซ้อมกู้คืนมา ${-d} วัน` : d === 0 ? "ถึงกำหนดซ้อมกู้คืนวันนี้" : `ซ้อมกู้คืนอีก ${d} วัน`,
    sub: `กำหนด ${formatDate(due)} · บันทึกผลที่ ตั้งค่า › สำรองข้อมูล`,
  }];
}
