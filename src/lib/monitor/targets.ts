import "server-only";
import { prisma } from "@/lib/prisma";
import { MONITOR_MIN_GAP_MS, MONITOR_TIMEOUT_MS, inMonitorWindow } from "./monitor.pure";

/** รายการที่ส่งให้สคริปต์ Agent ตรวจ — ASCII ล้วน (targetError บังคับตอนบันทึก) */
export type MonitorTarget = { id: number; type: string; target: string; timeoutMs: number };

/**
 * เครื่องที่ตรวจบริการ = เครื่องสแกนของโรงพยาบาล (isNetworkScanner และไม่มี scanPrefix ของสาขา)
 * — เครื่องเดียวที่ต่อสายอยู่วงหลัก เห็นทั้งเครื่องในองค์กร (FortiGate) และอินเทอร์เน็ต
 */
export function isMonitorProbe(d: { isNetworkScanner: boolean; scanPrefix: string | null }): boolean {
  return d.isNetworkScanner && !d.scanPrefix;
}

/**
 * รายการตรวจสำหรับคำตอบ heartbeat — undefined = รอบนี้ไม่ต้องตรวจ
 * (นอกเวลาตรวจ · ไม่มีบริการ · เพิ่งตรวจไปไม่ถึง 4 นาที: งาน heartbeat ปกติกับงาน poll 5 นาทีชนกันได้)
 */
export async function monitorTargetsFor(d: { isNetworkScanner: boolean; scanPrefix: string | null }, now: Date): Promise<MonitorTarget[] | undefined> {
  if (!isMonitorProbe(d) || !inMonitorWindow(now.getTime())) return undefined;
  const rows = await prisma.monitorService.findMany({
    where: { OR: [{ pausedUntil: null }, { pausedUntil: { lte: now } }] },
    select: { id: true, checkType: true, target: true, lastCheckedAt: true },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  if (!rows.length) return undefined;
  const latest = Math.max(...rows.map((r) => r.lastCheckedAt?.getTime() ?? 0));
  if (now.getTime() - latest < MONITOR_MIN_GAP_MS) return undefined;
  return rows.map((r) => ({ id: r.id, type: r.checkType, target: r.target, timeoutMs: MONITOR_TIMEOUT_MS }));
}
