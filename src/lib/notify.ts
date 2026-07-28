import "server-only";
import type { Alerts, AlertItem } from "@/lib/alerts";
import { prisma } from "@/lib/prisma";
import { getNotifyConfig } from "@/lib/notify-config";
import { throttleSlowAlert } from "@/lib/utils/alert-throttle";

/** บันทึกทุกครั้งที่ส่ง (ทดสอบหรืออัตโนมัติจาก cron) — ไว้วินิจฉัยว่าทำไมแจ้งเตือนไม่เข้า ไม่ให้ล้มทั้ง flow ถ้าเขียน log ไม่สำเร็จ */
async function logNotify(channel: "discord" | "telegram", success: boolean, message: string): Promise<void> {
  try {
    await prisma.notifyLog.create({ data: { channel, success, message: message.slice(0, 500) } });
  } catch {}
}

/** ส่งข้อความเข้า Discord ผ่าน webhook (payload = content หรือ embeds) — อ่าน webhook จากหน้าตั้งค่าก่อน ไม่มีค่อย fallback env */
export async function postDiscord(payload: { content?: string; embeds?: unknown[] }): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getNotifyConfig();
  const url = cfg.discordWebhookUrl;
  if (!url) {
    await logNotify("discord", false, "ยังไม่ได้ตั้งค่า Discord webhook");
    return { ok: false, error: "ยังไม่ได้ตั้งค่า Discord webhook (ตั้งได้ที่หน้าตั้งค่า หรือ env DISCORD_WEBHOOK_URL)" };
  }
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    // Discord ตอบ 204 No Content เมื่อสำเร็จ
    if (!r.ok && r.status !== 204) {
      const t = await r.text().catch(() => "");
      const error = `Discord HTTP ${r.status} ${t.slice(0, 200)}`;
      await logNotify("discord", false, error);
      return { ok: false, error };
    }
    await logNotify("discord", true, payload.content ?? "ส่งข้อความ (embed) สำเร็จ");
    return { ok: true };
  } catch (e) {
    const error = (e as Error).message;
    await logNotify("discord", false, error);
    return { ok: false, error };
  }
}

/**
 * ส่งข้อความเข้า Telegram ผ่าน Bot API — เลือกใช้แทน/คู่กับ Discord ได้ (ไม่ต้องมี Official Account เหมือน LINE)
 * ไม่ใช้ parse_mode ตามค่าเริ่มต้น เพราะเนื้อหาที่มาจากชื่ออุปกรณ์/ผู้ใช้อาจมีอักขระที่ทำให้ตัวแยกวิเคราะห์ Markdown ของ Telegram พังจนส่งไม่สำเร็จ (400)
 * ใช้ parse_mode เฉพาะข้อความสั้นที่คุมเนื้อหาเองแน่นอน (เช่นปุ่มทดสอบ)
 */
export async function postTelegram(text: string, opts?: { markdown?: boolean }): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getNotifyConfig();
  if (!cfg.telegramBotToken || !cfg.telegramChatId) {
    await logNotify("telegram", false, "ยังไม่ได้ตั้งค่า Telegram bot token / chat id");
    return { ok: false, error: "ยังไม่ได้ตั้งค่า Telegram bot token หรือ chat id ที่หน้าตั้งค่า" };
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${cfg.telegramBotToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: cfg.telegramChatId, text, ...(opts?.markdown ? { parse_mode: "Markdown" } : {}) }),
    });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body?.ok) {
      const error = `Telegram HTTP ${r.status} ${body?.description ?? ""}`.trim();
      await logNotify("telegram", false, error);
      return { ok: false, error };
    }
    await logNotify("telegram", true, text);
    return { ok: true };
  } catch (e) {
    const error = (e as Error).message;
    await logNotify("telegram", false, error);
    return { ok: false, error };
  }
}

function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

function section(label: string, items: AlertItem[], max = 6): string {
  if (items.length === 0) return "";
  const base = siteBase();
  const shown = items.slice(0, max).map((i) => {
    const name = base ? `[${i.name}](${base}${i.href})` : i.name;
    return `• ${name} — ${i.sub}`;
  }).join("\n");
  const more = items.length > max ? `\n…และอีก ${items.length - max} รายการ` : "";
  return `**${label} (${items.length})**\n${shown}${more}`;
}

/**
 * ทุกหมวดของ Alerts ที่ digest ต้องส่ง เรียงจากด่วนสุดไปหาแค่ควรรู้ — ต้องอัปเดตที่นี่ทุกครั้งที่เพิ่มหมวดใหม่ใน alerts.ts
 * (บั๊กเดิม: alerts.ts มี 13 หมวด แต่ digest ส่งแค่ 6 หมวด ที่เหลือเห็นได้เฉพาะเปิด /alerts เอง)
 *
 * throttle: true = หมวด "นับถอยหลังไกลๆ" (ประกัน/สัญญา/ใบอนุญาตที่ยังเหลือเวลาเป็นเดือน) — ส่งซ้ำทุกวันนาน 90 วัน
 * รายการเดิมกลายเป็น noise จนคนเลิกอ่าน จึงส่งเฉพาะสัปดาห์สุดท้าย (≤7 วัน) + เช็คพอยต์ทุก 7 วันก่อนหน้านั้น
 * (ดู throttleSlowAlert) ส่วน false = ปัญหาที่ "ค้างอยู่ตอนนี้" (เกินกำหนด/ของหมด/ไม่มีเจ้าของ) ต้องเตือนทุกวันจนกว่าจะแก้
 */
const DIGEST_SECTIONS: { key: keyof Alerts; label: string; throttle?: boolean }[] = [
  { key: "overdueRepair", label: "🛠️ ส่งซ่อมเกินกำหนดคืน" },
  { key: "dueTodayRepair", label: "⏰ ส่งซ่อมครบกำหนดคืนวันนี้" },
  { key: "pmOverdue", label: "🗓️ PM เกินกำหนด" },
  { key: "pmDueToday", label: "⏰ PM ครบกำหนดวันนี้" },
  { key: "pendingRequests", label: "📥 ใบแจ้งซ่อมรอรับเข้า" },
  { key: "overdueLoan", label: "📤 ยืมอุปกรณ์เกินกำหนดคืน" },
  { key: "noOwner", label: "⚠️ ใช้งานอยู่แต่ไม่มีผู้ถือครอง" },
  { key: "outOfStock", label: "📦 ของสิ้นเปลืองหมด" },
  { key: "warrantyExpired", label: "🛡️ ประกันหมดแล้ว" },
  { key: "lowStock", label: "📦 ของสิ้นเปลืองต่ำกว่าจุดสั่งซื้อ" },
  { key: "upsBattery", label: "🔋 UPS เปลี่ยนแบต (30 วัน)", throttle: true },
  { key: "sim", label: "📱 SIM ใกล้หมด (30 วัน)", throttle: true },
  { key: "warranty", label: "🛡️ ประกันใกล้หมด (90 วัน)", throttle: true },
  { key: "componentWarranty", label: "🖥️ ประกันชิ้นส่วนคอมใกล้หมด (90 วัน)", throttle: true },
  { key: "ispContract", label: "🌐 สัญญา ISP ใกล้หมด (90 วัน)", throttle: true },
  { key: "contractExpiring", label: "📄 สัญญา/MA ใกล้หมด (60 วัน)", throttle: true },
  { key: "software", label: "💿 Software หมดอายุ (90 วัน)", throttle: true },
];

function digestSection(a: Alerts, s: (typeof DIGEST_SECTIONS)[number]): AlertItem[] {
  const items = a[s.key] as AlertItem[];
  return s.throttle ? throttleSlowAlert(items) : items;
}

function digestTotal(a: Alerts): number {
  return DIGEST_SECTIONS.reduce((s, sec) => s + digestSection(a, sec).length, 0);
}

/** สร้าง embed สรุป alert สำหรับ Discord — คืน null ถ้าไม่มีอะไรต้องเตือน */
export function formatAlertsDigest(a: Alerts): { embeds: unknown[] } | null {
  if (digestTotal(a) === 0 && a.notInspected === 0) return null;
  const body = [
    ...DIGEST_SECTIONS.map((s) => section(s.label, digestSection(a, s))),
    a.notInspected > 0 ? `**🗓️ ยังไม่ตรวจ PM ปีนี้: ${a.notInspected} เครื่อง**` : "",
  ].filter(Boolean).join("\n\n");
  const description = body.length > 4000 ? body.slice(0, 3990) + "\n…" : body;
  const base = siteBase();
  return {
    embeds: [{
      title: `🔔 สรุปแจ้งเตือน SEMed IT · ด่วน ${a.urgentCount} รายการ`,
      url: base ? `${base}/alerts` : undefined,
      description,
      color: 0x22c55e,
    }],
  };
}

/** เนื้อหาเดียวกับ formatAlertsDigest แต่เป็นข้อความล้วน (ไม่มี ** หรือ [text](url)) — ใช้กับ Telegram ที่ไม่เปิด parse_mode */
export function formatAlertsDigestText(a: Alerts): string | null {
  if (digestTotal(a) === 0 && a.notInspected === 0) return null;
  const plainSection = (label: string, items: AlertItem[], max = 6): string => {
    if (items.length === 0) return "";
    const shown = items.slice(0, max).map((i) => `• ${i.name} — ${i.sub}`).join("\n");
    const more = items.length > max ? `\n…และอีก ${items.length - max} รายการ` : "";
    return `${label} (${items.length})\n${shown}${more}`;
  };
  const body = [
    ...DIGEST_SECTIONS.map((s) => plainSection(s.label, digestSection(a, s))),
    a.notInspected > 0 ? `🗓️ ยังไม่ตรวจ PM ปีนี้: ${a.notInspected} เครื่อง` : "",
  ].filter(Boolean).join("\n\n");
  const base = siteBase();
  const header = `🔔 สรุปแจ้งเตือน SEMed IT · ด่วน ${a.urgentCount} รายการ${base ? `\n${base}/alerts` : ""}`;
  const full = `${header}\n\n${body}`;
  return full.length > 4000 ? full.slice(0, 3990) + "\n…" : full;
}
