import { prisma } from "@/lib/prisma";

/** ตกลงกันไว้ตอน grill: เก็บ change log 90 วัน, heartbeat bucket (สำหรับกราฟ 72 ชม.) 7 วัน */
export const CHANGE_RETENTION_DAYS = 90;
export const HEARTBEAT_BUCKET_RETENTION_DAYS = 7;

/**
 * ลบข้อมูลเก่าของ Agent Computers — เรียกจาก cron รายวันที่มีอยู่แล้ว (notify) แทนที่จะสร้าง
 * cron ตัวใหม่ เพราะ Vercel free plan จำกัดไว้แค่ 2 cron (ใช้ backup กับ notify ไปแล้ว)
 */
export async function cleanupAgentComputersRetention(): Promise<{ changesDeleted: number; heartbeatsDeleted: number }> {
  const changeCutoff = new Date(Date.now() - CHANGE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const heartbeatCutoff = new Date(Date.now() - HEARTBEAT_BUCKET_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const [changes, heartbeats] = await Promise.all([
    prisma.agentDeviceChange.deleteMany({ where: { createdAt: { lt: changeCutoff } } }),
    prisma.agentHeartbeatBucket.deleteMany({ where: { hourBucket: { lt: heartbeatCutoff } } }),
  ]);

  return { changesDeleted: changes.count, heartbeatsDeleted: heartbeats.count };
}
