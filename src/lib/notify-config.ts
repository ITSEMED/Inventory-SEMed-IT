import { getAppSettings } from "@/lib/actions/app-settings";
import { decrypt } from "@/lib/crypto";

/**
 * ค่าตั้งค่าช่องทางแจ้งเตือนภายนอก (Discord/Telegram) — เก็บใน AppSetting แบบเข้ารหัส (ดู [[repair-system-overhaul-plan]])
 * หน้าตั้งค่าชนะเสมอถ้ามีค่า · ไม่มีค่าในหน้าตั้งค่า → fallback ไป env (กันแจ้งเตือนดับตอน deploy ครั้งแรก)
 */
export const NOTIFY_CONFIG_KEYS = ["notify_discord_webhook", "notify_telegram_bot_token", "notify_telegram_chat_id"] as const;

export type NotifyConfig = {
  discordWebhookUrl: string | null;
  telegramBotToken: string | null;
  telegramChatId: string | null;
  /** true = ค่านี้มาจากหน้าตั้งค่า (เข้ารหัสไว้ใน DB) · false = ยังใช้ env อยู่ (หรือไม่มีค่าเลย) */
  discordFromSettings: boolean;
  telegramFromSettings: boolean;
};

export async function getNotifyConfig(): Promise<NotifyConfig> {
  const map = await getAppSettings([...NOTIFY_CONFIG_KEYS]);
  const dbWebhook = map.notify_discord_webhook ? decrypt(map.notify_discord_webhook) : null;
  const dbToken = map.notify_telegram_bot_token ? decrypt(map.notify_telegram_bot_token) : null;
  const dbChatId = map.notify_telegram_chat_id?.trim() || null;

  return {
    discordWebhookUrl: dbWebhook || process.env.DISCORD_WEBHOOK_URL?.trim() || null,
    telegramBotToken: dbToken || null,
    telegramChatId: dbChatId,
    discordFromSettings: !!dbWebhook,
    telegramFromSettings: !!dbToken,
  };
}
