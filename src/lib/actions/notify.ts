"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { getAlerts } from "@/lib/alerts";
import { postDiscord, postTelegram, formatAlertsDigest } from "@/lib/notify";
import { getPolicy } from "@/lib/policy/policy-server";
import { getNotifyConfig } from "@/lib/notify-config";
import { encrypt } from "@/lib/crypto";
import { isPushConfigured } from "@/lib/push-vapid";
import { logAudit } from "./audit";

const DISCORD_WEBHOOK_RE = /^https:\/\/((ptb|canary)\.)?(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+(\?.*)?$/;
const DISCORD_WEBHOOK_ERROR = "Webhook URL ไม่ถูกรูปแบบ — ต้องขึ้นต้นด้วย https://discord.com/api/webhooks/";

/** หมวดที่ไม่ผูกกับ RequestStream (ไม่มี stream.code ให้ query) — ชื่อ+ป้ายกำหนดตายตัวในโค้ด */
const FIXED_DISCORD_CATEGORIES = [
  { category: "design", label: "งานสั่งทำกราฟิก" },
  { category: "procurement", label: "เบิกของ / จัดซื้อ" },
  { category: "loan", label: "ยืม-คืนอุปกรณ์" },
  { category: "idea", label: "ไอเดียปรับปรุงพัฒนาระบบ" },
  // 2 หมวดนี้ไม่ได้มาจากฟอร์มสาธารณะ แต่มาจาก cron รายวัน — เดิมทั้งคู่ยิงเข้าช่องทางกลาง
  // อย่างเดียว แยกห้องกันไม่ได้ และถ้าช่องทางกลางว่าง งานทั้งสองเงียบไปพร้อมกัน (เจอจริง 2569-09-19)
  { category: "digest", label: "สรุปแจ้งเตือนรายวัน" },
  { category: "backup", label: "ผลสำรองข้อมูลรายวัน" },
] as const;

/** ทดสอบส่งสรุป alert เข้า Discord ทันที (admin เท่านั้น) */
export async function sendTestDigest(): Promise<{ ok: boolean; error?: string; sent?: boolean }> {
  try {
    await requireAdmin();
    const alerts = await getAlerts();
    const payload =
      formatAlertsDigest(alerts, await getPolicy()) ?? {
        embeds: [{
          title: "🔔 ทดสอบ Nexus",
          description: "ทดสอบการเชื่อมต่อ Discord สำเร็จ — ตอนนี้ไม่มีรายการแจ้งเตือนค้าง",
          color: 0x22c55e,
        }],
      };
    // หมวด "digest" — ต้องตรงกับ cron/notify เสมอ ไม่งั้นปุ่มทดสอบจะยิงคนละห้องกับของจริง
    const r = await postDiscord(payload, "digest");
    return r.ok ? { ok: true, sent: true } : { ok: false, error: r.error };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ทดสอบส่งข้อความเข้า Telegram ทันที (admin เท่านั้น) */
export async function sendTestTelegram(): Promise<{ ok: boolean; error?: string; sent?: boolean }> {
  try {
    await requireAdmin();
    const r = await postTelegram("🔔 ทดสอบการเชื่อมต่อ Telegram จากระบบ Nexus สำเร็จ");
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
    const op = await requireAdmin();
    // ตรวจรูปแบบก่อนเก็บ — เดิมเก็บตามที่วาง ค่าผิดไปรู้ตอนแจ้งเตือนรายวันส่งไม่ออก
    const hook = input.discordWebhookUrl?.trim();
    if (hook && !DISCORD_WEBHOOK_RE.test(hook)) return { ok: false, error: DISCORD_WEBHOOK_ERROR };
    const tgToken = input.telegramBotToken?.trim();
    if (tgToken && !/^\d+:[\w-]{20,}$/.test(tgToken)) return { ok: false, error: "Bot Token ของ Telegram ไม่ถูกรูปแบบ (ตัวเลข:ตัวอักษร เช่น 123456:ABC-DEF…)" };
    const tgChat = input.telegramChatId?.trim();
    if (tgChat && !/^(-?\d+|@[A-Za-z][\w]{3,})$/.test(tgChat)) return { ok: false, error: "Chat ID ของ Telegram ต้องเป็นตัวเลข (กลุ่มขึ้นต้นด้วย -) หรือ @ชื่อช่อง" };
    const changed: string[] = [];
    const note = (label: string, v: string | null | undefined) => changed.push(`${label} ${v?.trim() ? "ตั้งค่าใหม่" : "ล้างค่า"}`);
    if (input.discordWebhookUrl !== undefined) note("Discord webhook กลาง", input.discordWebhookUrl);
    if (input.telegramBotToken !== undefined) note("Telegram bot token", input.telegramBotToken);
    if (input.telegramChatId !== undefined) note("Telegram chat ID", input.telegramChatId);
    if (input.lineChannelSecret !== undefined) note("LINE channel secret", input.lineChannelSecret);
    if (input.lineChannelAccessToken !== undefined) note("LINE access token", input.lineChannelAccessToken);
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
    // ไม่ใส่ค่า secret ลง audit — บอกแค่ว่าช่องไหนถูกตั้งใหม่หรือล้าง
    if (changed.length > 0) await logAudit({ entity: "app_setting", entityRef: "notify_channels", action: "update", byEmail: op.email, summary: `ช่องทางแจ้งเตือน: ${changed.join(" · ")}` });
    revalidatePath("/settings/notify-channels");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type DiscordChannelRow = { category: string; label: string; configured: boolean };

/**
 * ห้อง Discord แยกต่อทีมที่มีให้ตั้งค่าตอนนี้ — สร้างจาก RequestStream ที่ยังเปิดใช้งาน (IT/HIS/CRM/...
 * ตามที่แอดมินตั้งไว้ที่ /settings/service-desk) ต่อท้ายด้วยหมวดคงที่ 4 อัน (ยืม/เบิก/กราฟิก/ไอเดีย)
 * ไม่คืนค่า URL จริง — บอกแค่ว่าตั้งเฉพาะทีมนั้นไว้หรือยัง (ไม่ตั้ง = สืบทอดช่องทางกลาง)
 */
export async function getDiscordChannelStatus(): Promise<DiscordChannelRow[]> {
  await requireAdmin();
  const [cfg, streams] = await Promise.all([
    getNotifyConfig(),
    prisma.requestStream.findMany({ where: { active: true, deletedAt: null }, orderBy: { sortOrder: "asc" }, select: { code: true, name: true } }),
  ]);
  const streamRows = streams.map((s) => ({ category: s.code, label: s.name, configured: !!cfg.discordChannels[s.code] }));
  const fixedRows = FIXED_DISCORD_CATEGORIES.map((c) => ({ category: c.category, label: c.label, configured: !!cfg.discordChannels[c.category] }));
  return [...streamRows, ...fixedRows];
}

/** ตั้ง/ลบ webhook เฉพาะประเภทงานหนึ่ง — เก็บรวมเป็น JSON เดียวใน AppSetting (อ่าน-แก้-เขียนทับทั้งก้อนเสมอ
 *  เพราะเข้ารหัสทั้งก้อน ไม่ใช่รายคีย์) ส่ง webhookUrl=null หรือสตริงว่างเพื่อลบ (กลับไปใช้ช่องทางกลาง) */
export async function saveDiscordChannelWebhook(category: string, webhookUrl: string | null): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireAdmin();
    if (!category.trim()) return { ok: false, error: "ไม่ระบุประเภทงาน" };
    const trimmed = webhookUrl?.trim();
    if (trimmed && !DISCORD_WEBHOOK_RE.test(trimmed)) return { ok: false, error: DISCORD_WEBHOOK_ERROR };
    const cfg = await getNotifyConfig();
    const next = { ...cfg.discordChannels };
    if (trimmed) next[category] = trimmed; else delete next[category];
    const value = Object.keys(next).length > 0 ? encrypt(JSON.stringify(next)) : null;
    await prisma.appSetting.upsert({ where: { key: "notify_discord_channels" }, update: { value }, create: { key: "notify_discord_channels", value } });
    await logAudit({ entity: "app_setting", entityRef: `notify_discord:${category}`, action: "update", byEmail: op.email, summary: trimmed ? `ตั้งห้อง Discord เฉพาะของหมวด "${category}"` : `ยกเลิกห้อง Discord เฉพาะของหมวด "${category}" (กลับไปใช้ช่องทางกลาง)` });
    revalidatePath("/settings/notify-channels");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ทดสอบส่งข้อความเข้าห้อง Discord ของประเภทงานหนึ่ง (ยิงเข้าช่องทางกลางถ้าประเภทนั้นยังไม่ได้ตั้งเฉพาะ) */
export async function sendTestDiscordChannel(category: string, label: string): Promise<{ ok: boolean; error?: string; sent?: boolean }> {
  try {
    await requireAdmin();
    const r = await postDiscord({
      embeds: [{ title: `🔔 ทดสอบห้อง: ${label}`, description: "ทดสอบการเชื่อมต่อ Discord สำหรับหมวดนี้สำเร็จ", color: 0x22c55e }],
    }, category);
    return r.ok ? { ok: true, sent: true } : { ok: false, error: r.error };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type NotifyLogRow = { id: number; channel: "discord" | "telegram" | "line"; success: boolean; message: string | null; createdAt: string };

/** ประวัติการส่งล่าสุด — ทั้งทดสอบและอัตโนมัติจาก cron */
export async function getRecentNotifyLog(): Promise<NotifyLogRow[]> {
  await requireAdmin();
  const rows = await prisma.notifyLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 });
  return rows.map((r) => ({ id: r.id, channel: r.channel, success: r.success, message: r.message, createdAt: r.createdAt.toISOString() }));
}

export type NotifyChannelStat = { ok: number; fail: number; lastOkAt: string | null; lastFailAt: string | null; lastFailMessage: string | null };
const STAT_DAYS = 30;

/**
 * ภาพรวมการส่งต่อช่องทางใน 30 วันล่าสุด (แผงสถานะบนสุดของ /settings/notify-channels) + สถานะกุญแจ VAPID ของแจ้งเตือนนอกเว็บ
 * นับจาก notify_logs — ช่องทางที่ไม่เคยตั้งค่าไม่ถูกบันทึกเป็น "ส่งไม่ออก" แล้ว (ดู postDiscord/postTelegram ใน lib/notify.ts)
 */
export async function getNotifyOverview(): Promise<{ days: number; stats: Record<"discord" | "telegram" | "line", NotifyChannelStat>; pushConfigured: boolean }> {
  await requireAdmin();
  const since = new Date(Date.now() - STAT_DAYS * 86_400_000);
  const [groups, lastFails] = await Promise.all([
    prisma.notifyLog.groupBy({ by: ["channel", "success"], where: { createdAt: { gte: since } }, _count: { _all: true }, _max: { createdAt: true } }),
    prisma.notifyLog.findMany({ where: { success: false, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, distinct: ["channel"], select: { channel: true, message: true } }),
  ]);
  const blank = (): NotifyChannelStat => ({ ok: 0, fail: 0, lastOkAt: null, lastFailAt: null, lastFailMessage: null });
  const stats = { discord: blank(), telegram: blank(), line: blank() };
  for (const g of groups) {
    const st = stats[g.channel];
    if (g.success) { st.ok = g._count._all; st.lastOkAt = g._max.createdAt?.toISOString() ?? null; }
    else { st.fail = g._count._all; st.lastFailAt = g._max.createdAt?.toISOString() ?? null; }
  }
  for (const f of lastFails) stats[f.channel].lastFailMessage = f.message;
  return { days: STAT_DAYS, stats, pushConfigured: isPushConfigured() };
}
