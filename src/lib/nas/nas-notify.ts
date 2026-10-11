import "server-only";
import { prisma } from "@/lib/prisma";
import { postDiscord } from "@/lib/notify";
import { formatDateTime } from "@/lib/utils";
import { nasAgeText } from "./report-util";

/**
 * แจ้ง Discord ทันทีเมื่อข้อมูลของ NAS ไม่เข้า — เรียกจาก POST /api/nas/report (ตัวส่งติดต่อมาทุกชั่วโมง จึงใช้เป็นจังหวะตรวจได้
 * โดยไม่ต้องมี cron เพิ่ม) · กรณีเครื่องตัวส่งดับเองไม่มีใครเรียกเข้ามา จึงยังพึ่งสรุปรายวันของหมวด nasOffline
 *
 * กันส่งซ้ำ: ดูจากบันทึกการส่ง (notify_logs) ที่ขึ้นต้นด้วยรหัสของเครื่อง — เหตุเดียวกันเตือนซ้ำได้วันละครั้งจนกว่าจะหาย
 * ต้องเรียกผ่าน after() ใน Route Handler เสมอ (ไม่งั้น Vercel ตัดทิ้งหลังส่ง response)
 */
const DAY_MS = 24 * 3_600_000;
const AMBER = 0xf59e0b, GREEN = 0x22c55e;
const link = (id: number) => (process.env.NEXT_PUBLIC_SITE_URL ? `${process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")}/network/nas?nas=${id}` : undefined);

async function sentRecently(key: string, now: Date): Promise<boolean> {
  const hit = await prisma.notifyLog.findFirst({
    where: { channel: "discord", success: true, message: { startsWith: `[${key}] ` }, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
    select: { id: true },
  });
  return hit != null;
}

export async function notifyNasLate(device: { id: number; name: string; collectedAt: Date }, cause: string, now: Date): Promise<void> {
  try {
    const key = `nas-late-${device.id}`;
    if (await sentRecently(key, now)) return;
    await postDiscord({
      embeds: [{
        title: `🔌 NAS ข้อมูลไม่เข้า — ${device.name}`.slice(0, 250),
        description: `ข้อมูลล่าสุดจาก NAS คือ ${formatDateTime(device.collectedAt)} (${nasAgeText(now.getTime() - device.collectedAt.getTime())})\n${cause}`.slice(0, 1000),
        url: link(device.id), color: AMBER,
      }],
    }, key);
  } catch (e) {
    console.error("nas late notify failed:", (e as Error).message);
  }
}

export async function notifyNasRecovered(device: { id: number; name: string }, gapMs: number, now: Date): Promise<void> {
  try {
    // แจ้งว่ากลับมาเฉพาะเมื่อเคยแจ้งว่าหายไปในรอบนี้ — ช่องว่างที่ไม่เคยเตือน (เช่น เพิ่งติดตั้ง) ไม่ต้องบอก
    if (gapMs < DAY_MS && !(await sentRecently(`nas-late-${device.id}`, now))) return;
    await postDiscord({
      embeds: [{ title: `✅ NAS กลับมาส่งข้อมูลแล้ว — ${device.name}`.slice(0, 250), description: `ข้อมูลขาดไป ${nasAgeText(gapMs).replace(/ก่อน$/, "").trim()}`, url: link(device.id), color: GREEN }],
    }, `nas-back-${device.id}`);
  } catch (e) {
    console.error("nas recovered notify failed:", (e as Error).message);
  }
}
