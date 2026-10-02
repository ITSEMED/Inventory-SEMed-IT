import { prisma } from "@/lib/prisma";
import type { PmDeviceType } from "@prisma/client";
import {
  PM_AUTO_CHECK_CONFIG_KEY,
  deviceTypeSupportsAgent,
  evaluateRule,
  parsePmAutoCheckConfig,
  type PmRuleKey,
} from "@/lib/pm-auto-check";

export type PmAutoCheckSyncTarget = {
  id: number;
  deviceType: PmDeviceType;
  assetId: number | null;
  status: string;
  checklistItems: { id: number; ruleKey: string | null; checked: boolean; manualOverride: boolean; kind: string; result: "pass" | "fail" | "na" | null }[];
};

/**
 * เดินเช็ค auto-check ของทุก PmSchedule ที่ส่งเข้ามา แล้วเขียนทับ checked ของ item ที่ยังไม่เคยถูกคน
 * แตะ (manualOverride=false) ตามผลจริงจาก Agent — เรียกจาก /pm (server component) ทุกครั้งที่โหลดหน้า
 * (หน้านี้ dynamic="force-dynamic" ไม่ cache อยู่แล้ว) ดู docs/adr/0009-pm-checklist-agent-autocheck.md
 *
 * ข้ามงานที่ปิดแล้ว (status=done) เสมอ — ปิดงานแปลว่าผลตรวจ ณ ตอนนั้นสรุปแล้ว ไม่ควรมีอะไรมาเปลี่ยนย้อนหลัง
 */
/** คืน Map<itemId, {checked, result}> เฉพาะรายการที่เพิ่งเปลี่ยนจริง — ให้ caller เอาไปแปะทับ in-memory list
 *  ที่ query มาก่อนหน้านี้ได้เลย ไม่ต้อง query schedules ซ้ำรอบสองหลัง sync เสร็จ
 *
 *  ADR 0024: auto-check เขียนได้แค่ "ผ่าน" (เกณฑ์ผ่าน) หรือล้างกลับเป็น "ยังไม่ตอบ" เท่านั้น — ไม่เคยเขียน
 *  "ไม่ผ่าน" เอง (ADR 0009: ไม่มีสัญญาณ ≠ ไม่ผ่าน) และไม่แตะข้อที่ไม่ใช่ ผ่าน/ไม่ผ่าน/N/A (ตัวเลข/ข้อความ) */
export async function syncPmAutoChecks(schedules: PmAutoCheckSyncTarget[]): Promise<Map<number, { checked: boolean; result: "pass" | null }>> {
  const result = new Map<number, { checked: boolean; result: "pass" | null }>();
  const candidates = schedules.filter(
    (s) =>
      s.status !== "done" &&
      s.assetId != null &&
      deviceTypeSupportsAgent(s.deviceType) &&
      s.checklistItems.some((c) => c.ruleKey && !c.manualOverride && c.kind === "passfail")
  );
  if (candidates.length === 0) return result;

  const settingRow = await prisma.appSetting.findUnique({ where: { key: PM_AUTO_CHECK_CONFIG_KEY } });
  const config = parsePmAutoCheckConfig(settingRow?.value ?? null);

  const assetIds = [...new Set(candidates.map((s) => s.assetId as number))];
  const agentDevices = await prisma.agentDevice.findMany({
    where: { assetId: { in: assetIds } },
    select: {
      assetId: true,
      lastFullScanAt: true,
      edrInstalled: true,
      lastPatchAt: true,
      cpuTempC: true,
      volumes: { select: { freeGb: true, sizeGb: true } },
      disks: { select: { healthStatus: true, wearLevelPercent: true } },
      software: { select: { isBlacklisted: true } },
    },
  });
  const byAssetId = new Map(agentDevices.map((d) => [d.assetId as number, d]));

  const checkedUpdates: { itemId: number; checked: boolean; result: "pass" | null }[] = [];
  for (const schedule of candidates) {
    const agent = schedule.assetId != null ? byAssetId.get(schedule.assetId) ?? null : null;
    for (const item of schedule.checklistItems) {
      if (!item.ruleKey || item.manualOverride || item.kind !== "passfail") continue;
      const verdict = evaluateRule(item.ruleKey as PmRuleKey, config, schedule.deviceType, agent);
      const desired = verdict ? ("pass" as const) : null;
      if (verdict !== null && (verdict !== item.checked || desired !== item.result)) {
        checkedUpdates.push({ itemId: item.id, checked: verdict, result: desired });
      }
    }
  }
  if (checkedUpdates.length === 0) return result;

  await prisma.$transaction([
    ...checkedUpdates.map((u) => prisma.pmChecklistItem.update({ where: { id: u.itemId }, data: { checked: u.checked, result: u.result } })),
    prisma.pmChecklistItemEvent.createMany({
      data: checkedUpdates.map((u) => ({ itemId: u.itemId, source: "auto" as const, checked: u.checked, result: u.result })),
    }),
  ]);
  for (const u of checkedUpdates) result.set(u.itemId, { checked: u.checked, result: u.result });
  return result;
}
