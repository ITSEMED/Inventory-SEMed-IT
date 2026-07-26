import "server-only";
import type { Alerts, AlertItem } from "@/lib/alerts";
import { prisma } from "@/lib/prisma";
import { getNotifyConfig } from "@/lib/notify-config";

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

/** สร้าง embed สรุป alert สำหรับ Discord — คืน null ถ้าไม่มีอะไรต้องเตือน */
export function formatAlertsDigest(a: Alerts): { embeds: unknown[] } | null {
  const total = a.warranty.length + a.upsBattery.length + a.sim.length + a.software.length + a.lowStock.length + a.componentWarranty.length;
  if (total === 0 && a.notInspected === 0) return null;
  const body = [
    section("🛡️ ประกันใกล้หมด (90 วัน)", a.warranty),
    section("🔋 UPS เปลี่ยนแบต (30 วัน)", a.upsBattery),
    section("📱 SIM ใกล้หมด (30 วัน)", a.sim),
    section("💿 Software หมดอายุ (90 วัน)", a.software),
    section("🖥️ ประกันชิ้นส่วนคอมใกล้หมด (90 วัน)", a.componentWarranty),
    section("📦 ของสิ้นเปลืองต่ำกว่าจุดสั่งซื้อ", a.lowStock),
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
  const total = a.warranty.length + a.upsBattery.length + a.sim.length + a.software.length + a.lowStock.length + a.componentWarranty.length;
  if (total === 0 && a.notInspected === 0) return null;
  const plainSection = (label: string, items: AlertItem[], max = 6): string => {
    if (items.length === 0) return "";
    const shown = items.slice(0, max).map((i) => `• ${i.name} — ${i.sub}`).join("\n");
    const more = items.length > max ? `\n…และอีก ${items.length - max} รายการ` : "";
    return `${label} (${items.length})\n${shown}${more}`;
  };
  const body = [
    plainSection("🛡️ ประกันใกล้หมด (90 วัน)", a.warranty),
    plainSection("🔋 UPS เปลี่ยนแบต (30 วัน)", a.upsBattery),
    plainSection("📱 SIM ใกล้หมด (30 วัน)", a.sim),
    plainSection("💿 Software หมดอายุ (90 วัน)", a.software),
    plainSection("🖥️ ประกันชิ้นส่วนคอมใกล้หมด (90 วัน)", a.componentWarranty),
    plainSection("📦 ของสิ้นเปลืองต่ำกว่าจุดสั่งซื้อ", a.lowStock),
    a.notInspected > 0 ? `🗓️ ยังไม่ตรวจ PM ปีนี้: ${a.notInspected} เครื่อง` : "",
  ].filter(Boolean).join("\n\n");
  const base = siteBase();
  const header = `🔔 สรุปแจ้งเตือน SEMed IT · ด่วน ${a.urgentCount} รายการ${base ? `\n${base}/alerts` : ""}`;
  const full = `${header}\n\n${body}`;
  return full.length > 4000 ? full.slice(0, 3990) + "\n…" : full;
}
