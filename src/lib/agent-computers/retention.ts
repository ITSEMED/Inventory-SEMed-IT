import { prisma } from "@/lib/prisma";
import { SCAN_VLANS } from "@/lib/ip-scanner/vlans";
import { MONITOR_CHECK_RETENTION_DAYS } from "@/lib/monitor/monitor.pure";

/** ตกลงกันไว้ตอน grill: เก็บ change log 90 วัน, heartbeat bucket (สำหรับกราฟ 72 ชม.) 7 วัน */
export const CHANGE_RETENTION_DAYS = 90;
export const HEARTBEAT_BUCKET_RETENTION_DAYS = 7;
/** หน้าสแกน IP: วงแขกเก็บ 90 วัน (พ.ร.บ.คอมพิวเตอร์ ม.26 — ผู้ใช้ตกลง 2569-10-26) · วงอื่นที่ไม่มีชื่อกำกับเก็บ 1 ปี */
export const GUEST_HOST_RETENTION_DAYS = 90;
export const INTERNAL_HOST_RETENTION_DAYS = 365;

/**
 * ลบข้อมูลเก่าของ Agent Computers — เรียกจาก cron รายวันที่มีอยู่แล้ว (notify) แทนที่จะสร้าง
 * cron ตัวใหม่ เพราะ Vercel free plan จำกัดไว้แค่ 2 cron (ใช้ backup กับ notify ไปแล้ว)
 */
export async function cleanupAgentComputersRetention(): Promise<{ changesDeleted: number; heartbeatsDeleted: number; scanHostsDeleted: number; monitorChecksDeleted: number }> {
  const changeCutoff = new Date(Date.now() - CHANGE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const heartbeatCutoff = new Date(Date.now() - HEARTBEAT_BUCKET_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const guestCutoff = new Date(Date.now() - GUEST_HOST_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const internalCutoff = new Date(Date.now() - INTERNAL_HOST_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const guestVlans = SCAN_VLANS.filter((v) => v.guest).map((v) => v.id);

  const monitorCutoff = new Date(Date.now() - MONITOR_CHECK_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const [changes, heartbeats, scanHosts, monitorChecks] = await Promise.all([
    prisma.agentDeviceChange.deleteMany({ where: { createdAt: { lt: changeCutoff } } }),
    prisma.agentHeartbeatBucket.deleteMany({ where: { hourBucket: { lt: heartbeatCutoff } } }),
    // วงแขกลบทั้งที่มีชื่อกำกับหรือไม่ก็ตาม (ข้อมูลส่วนบุคคลของคนนอก) · วงอื่นเก็บแถวที่คนตั้งชื่อไว้
    prisma.ipScanHost.deleteMany({
      where: { OR: [{ vlanId: { in: guestVlans }, lastSeenAt: { lt: guestCutoff } }, { vlanId: { notIn: guestVlans }, label: null, lastSeenAt: { lt: internalCutoff } }] },
    }),
    // ผลตรวจบริการดิบ (/network/monitor) — หน้าใช้แค่ 7 วัน เผื่อไว้ 35 วัน · เหตุล่ม (monitor_incidents) เก็บถาวร
    prisma.monitorCheck.deleteMany({ where: { at: { lt: monitorCutoff } } }),
  ]);

  return { changesDeleted: changes.count, heartbeatsDeleted: heartbeats.count, scanHostsDeleted: scanHosts.count, monitorChecksDeleted: monitorChecks.count };
}
