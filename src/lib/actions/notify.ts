"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { getAlerts } from "@/lib/alerts";
import { postDiscord, postTelegram, formatAlertsDigest } from "@/lib/notify";
import { getNotifyConfig } from "@/lib/notify-config";
import { encrypt } from "@/lib/crypto";

/** ทดสอบส่งสรุป alert เข้า Discord ทันที (admin เท่านั้น) */
export async function sendTestDigest(): Promise<{ ok: boolean; error?: string; sent?: boolean }> {
  try {
    await requireAdmin();
    const alerts = await getAlerts();
    const payload =
      formatAlertsDigest(alerts) ?? {
        embeds: [{
          title: "🔔 ทดสอบ SEMed IT",
          description: "ทดสอบการเชื่อมต่อ Discord สำเร็จ — ตอนนี้ไม่มีรายการแจ้งเตือนค้าง",
          color: 0x22c55e,
        }],
      };
    const r = await postDiscord(payload);
    return r.ok ? { ok: true, sent: true } : { ok: false, error: r.error };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ทดสอบส่งข้อความเข้า Telegram ทันที (admin เท่านั้น) */
export async function sendTestTelegram(): Promise<{ ok: boolean; error?: string; sent?: boolean }> {
  try {
    await requireAdmin();
    const r = await postTelegram("🔔 ทดสอบการเชื่อมต่อ Telegram จากระบบ SEMed IT สำเร็จ");
    return r.ok ? { ok: true, sent: true } : { ok: false, error: r.error };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** สถานะการตั้งค่าปัจจุบัน (ไม่คืนค่าจริงของ secret — บอกแค่ว่ามีการตั้งค่าไว้หรือยังและมาจากไหน)
 *  ต้องเป็น admin: ถึงจะไม่คืน token แต่ยังคืน telegramChatId ดิบ ๆ และบอกว่าตั้งค่าช่องทางไหนไว้บ้าง
 *  ซึ่งเป็นข้อมูลโครงสร้างระบบ — เดิมไม่มี guard ทั้งที่ทุกฟังก์ชันข้าง ๆ ในไฟล์นี้ใช้ requireAdmin() หมด */
export async function getNotifyStatus(): Promise<{
  discordConfigured: boolean; discordFromSettings: boolean;
  telegramConfigured: boolean; telegramFromSettings: boolean; telegramChatId: string | null;
  lineConfigured: boolean;
}> {
  await requireAdmin();
  const cfg = await getNotifyConfig();
  return {
    discordConfigured: !!cfg.discordWebhookUrl,
    discordFromSettings: cfg.discordFromSettings,
    telegramConfigured: !!(cfg.telegramBotToken && cfg.telegramChatId),
    telegramFromSettings: cfg.telegramFromSettings,
    telegramChatId: cfg.telegramChatId,
    lineConfigured: cfg.lineFromSettings,
  };
}

/** บันทึกช่องทางแจ้งเตือน — เข้ารหัส secret ก่อนเก็บ (admin เท่านั้น เพราะเป็นข้อมูลอ่อนไหวระดับระบบ) */
export async function saveNotifyConfig(input: {
  discordWebhookUrl?: string | null;
  telegramBotToken?: string | null;
  telegramChatId?: string | null;
  lineChannelSecret?: string | null;
  lineChannelAccessToken?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    const values: { key: string; value: string | null }[] = [];
    if (input.discordWebhookUrl !== undefined) {
      values.push({ key: "notify_discord_webhook", value: input.discordWebhookUrl?.trim() ? encrypt(input.discordWebhookUrl.trim()) : null });
    }
    if (input.telegramBotToken !== undefined) {
      values.push({ key: "notify_telegram_bot_token", value: input.telegramBotToken?.trim() ? encrypt(input.telegramBotToken.trim()) : null });
    }
    if (input.telegramChatId !== undefined) {
      values.push({ key: "notify_telegram_chat_id", value: input.telegramChatId?.trim() || null });
    }
    if (input.lineChannelSecret !== undefined) {
      values.push({ key: "notify_line_channel_secret", value: input.lineChannelSecret?.trim() ? encrypt(input.lineChannelSecret.trim()) : null });
    }
    if (input.lineChannelAccessToken !== undefined) {
      values.push({ key: "notify_line_channel_access_token", value: input.lineChannelAccessToken?.trim() ? encrypt(input.lineChannelAccessToken.trim()) : null });
    }
    await prisma.$transaction(
      values.map((v) => prisma.appSetting.upsert({ where: { key: v.key }, update: { value: v.value }, create: { key: v.key, value: v.value } }))
    );
    revalidatePath("/settings/notify-channels");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type NotifyLogRow = { id: number; channel: "discord" | "telegram" | "line"; success: boolean; message: string | null; createdAt: string };

/** ประวัติการส่งล่าสุด — ทั้งทดสอบและอัตโนมัติจาก cron */
export async function getRecentNotifyLog(): Promise<NotifyLogRow[]> {
  await requireAdmin();
  const rows = await prisma.notifyLog.findMany({ orderBy: { createdAt: "desc" }, take: 10 });
  return rows.map((r) => ({ id: r.id, channel: r.channel, success: r.success, message: r.message, createdAt: r.createdAt.toISOString() }));
}
