import "server-only";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

/** หมุนอัตโนมัติทุกกี่วัน — เรียกจาก rotateAgentSharedSecretIfDue() ใน cron/backup รายวัน */
export const AGENT_SECRET_ROTATE_AFTER_DAYS = 7;

/** secret ที่หมุนออกไปแล้วยังใช้ auth ได้ต่ออีกกี่วัน (กันเครื่องที่เพิ่งดาวน์โหลด installer หรือถูก
 *  resetAgentDeviceSecret แต่ยังไม่ทันติดต่อกลับมาก่อนรอบหมุนถัดไป) 2 เท่าของรอบหมุนปกติ */
const AGENT_SECRET_GRACE_DAYS = 14;

function generateSecret(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * สร้างแถวแรกถ้ายังไม่มีเลย — ใช้ตอน deploy ครั้งแรกหลังมีตารางนี้ (หรือฐานข้อมูลใหม่) เท่านั้น
 * ใช้ค่าจาก AGENT_REPORT_SECRET เดิมถ้า env นี้ยังตั้งไว้อยู่ กัน installer ที่เคยดาวน์โหลดไปก่อน deploy
 * รอบนี้ใช้ไม่ได้ทันที — ถ้าไม่มี env เดิมเลยก็สุ่มใหม่
 */
async function ensureSeeded(): Promise<void> {
  const count = await prisma.agentSharedSecret.count();
  if (count > 0) return;
  const seed = process.env.AGENT_REPORT_SECRET || generateSecret();
  await prisma.agentSharedSecret.create({ data: { secret: seed } }).catch(() => {}); // race เผื่อ request คู่ขนานสร้างพร้อมกัน
}

/** secret ล่าสุด — ใช้ฝังในสคริปต์ที่ generate ใหม่ (download/route.ts, latest-script/route.ts) */
export async function getCurrentAgentSecret(): Promise<string> {
  await ensureSeeded();
  const row = await prisma.agentSharedSecret.findFirst({ orderBy: { createdAt: "desc" } });
  if (!row) throw new Error("ไม่มี AgentSharedSecret แม้ seed แล้ว — ไม่ควรเกิดขึ้น");
  return row.secret;
}

/** secret ทุกตัวที่ยัง auth ผ่านได้ (ล่าสุด + ที่ยังอยู่ใน grace period) — verifyAgentAuth เทียบกับชุดนี้ */
export async function getValidAgentSecrets(): Promise<string[]> {
  await ensureSeeded();
  const since = new Date(Date.now() - AGENT_SECRET_GRACE_DAYS * 24 * 60 * 60 * 1000);
  const rows = await prisma.agentSharedSecret.findMany({
    where: { createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    take: 5, // ปกติมีแค่ 2 แถวในช่วง grace — กันไว้เผื่อ cron หมุนถี่ผิดปกติ ไม่ให้ query โตไม่จำกัด
  });
  if (rows.length > 0) return rows.map((r) => r.secret);
  // fallback: ไม่มีแถวไหนอยู่ใน grace เลย (เช่น cron ไม่ได้รันมานานผิดปกติ) — คืนตัวล่าสุดเสมอ กัน lockout ทั้งระบบ
  const latest = await prisma.agentSharedSecret.findFirst({ orderBy: { createdAt: "desc" } });
  return latest ? [latest.secret] : [];
}

export type AgentSecretStatus = { createdAt: Date; nextRotationDue: Date };

/** สถานะ secret ปัจจุบัน — ใช้โชว์ในหน้า settings */
export async function getAgentSecretStatus(): Promise<AgentSecretStatus> {
  await ensureSeeded();
  const row = await prisma.agentSharedSecret.findFirst({ orderBy: { createdAt: "desc" } });
  const createdAt = row!.createdAt;
  return { createdAt, nextRotationDue: new Date(createdAt.getTime() + AGENT_SECRET_ROTATE_AFTER_DAYS * 24 * 60 * 60 * 1000) };
}

/** หมุน secret ใหม่ทันที — เรียกจากปุ่ม "หมุนตอนนี้เลย" (แอดมิน) หรือ rotateAgentSharedSecretIfDue() */
export async function rotateAgentSharedSecret(): Promise<{ secret: string }> {
  const secret = generateSecret();
  await prisma.agentSharedSecret.create({ data: { secret } });
  // ล้างแถวที่พ้น grace period แล้ว กันตารางโตไม่จำกัด — แถวที่เพิ่งสร้างไม่มีทางถูกลบ (createdAt ใหม่สุดเสมอ)
  const since = new Date(Date.now() - AGENT_SECRET_GRACE_DAYS * 24 * 60 * 60 * 1000);
  await prisma.agentSharedSecret.deleteMany({ where: { createdAt: { lt: since } } });
  return { secret };
}

/**
 * เรียกจาก cron รายวัน (api/cron/backup) — หมุนเฉพาะตอนถึงกำหนดจริง (secret ล่าสุดอายุ >= 7 วัน)
 * ออกแบบให้ "เช็คทุกวันแล้วหมุนถ้าถึงกำหนด" แทนที่จะผูกกับวันตายตัว (ต่างจาก gc/drill รายสัปดาห์) —
 * ทนต่อ cron รันพลาดวันใดวันหนึ่ง เพราะเช็คใหม่ทุกวันถัดไปจนกว่าจะถึงกำหนดจริงแล้วหมุน
 */
export async function rotateAgentSharedSecretIfDue(): Promise<{ rotated: boolean }> {
  const { nextRotationDue } = await getAgentSecretStatus();
  if (new Date() < nextRotationDue) return { rotated: false };
  await rotateAgentSharedSecret();
  return { rotated: true };
}
