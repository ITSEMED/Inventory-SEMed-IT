import "server-only";
import type { Alerts, AlertItem } from "@/lib/alerts";
import { prisma } from "@/lib/prisma";
import { getNotifyConfig, resolveDiscordWebhook } from "@/lib/notify-config";
import { throttleSlowAlert } from "@/lib/utils/alert-throttle";
import { alertDigestLabel, categoriesFor } from "@/lib/alerts/registry";
import type { PolicySettings } from "@/lib/policy/policy.pure";

/**
 * ชื่อแผนกไว้ใส่ในข้อความ Discord ของฟอร์มสาธารณะ (ฟอร์มเก็บแค่ departmentId ไม่เก็บชื่อ) — คืน null
 * เงียบๆ ถ้าไม่มี id/หาไม่เจอ (ห้ามให้ query เสริมนี้ทำให้การแจ้งเตือนทั้งก้อนพัง) เรียกจากใน after()
 * ได้เสมอเพราะไม่ต้องรีบ ไม่กระทบเวลาตอบกลับฟอร์ม
 */
export async function departmentName(id: number | null | undefined): Promise<string | null> {
  if (!id) return null;
  try {
    const d = await prisma.department.findUnique({ where: { id }, select: { name: true } });
    return d?.name ?? null;
  } catch {
    return null;
  }
}

/** บันทึกทุกครั้งที่ส่ง (ทดสอบหรืออัตโนมัติจาก cron) — ไว้วินิจฉัยว่าทำไมแจ้งเตือนไม่เข้า ไม่ให้ล้มทั้ง flow ถ้าเขียน log ไม่สำเร็จ */
async function logNotify(channel: "discord" | "telegram" | "line", success: boolean, message: string): Promise<void> {
  try {
    await prisma.notifyLog.create({ data: { channel, success, message: message.slice(0, 500) } });
  } catch {}
}

export type DiscordEmbedField = { name: string; value: string; inline?: boolean };
export type DiscordEmbed = {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  timestamp?: string;
};

/**
 * สีเส้นขอบการ์ด embed ต่อประเภทงาน — แยกให้ตากวาดจับได้เร็วว่าข้อความไหนเรื่องอะไร (ถึงจะแยกห้องแล้วก็ตาม
 * เพราะช่องทางกลางยังใช้ปนกันได้ถ้าไม่ได้ตั้งห้องเฉพาะ) คีย์ตรงกับ category ที่ postDiscord() รับ
 */
export const DISCORD_CATEGORY_COLOR: Record<string, number> = {
  it_support: 0x3b82f6, // blue
  his: 0x0ea5e9, // sky
  crm: 0xf59e0b, // amber
  facility: 0x64748b, // slate
  design: 0xf97316, // orange
  procurement: 0x10b981, // emerald
  loan: 0xec4899, // pink
  idea: 0xeab308, // gold
};

/**
 * สร้าง field array ของ embed จากคู่ [ชื่อ, ค่า, inline?] — ตัดอันที่ค่าว่าง/undefined ทิ้งอัตโนมัติ
 * (ฟิลด์ optional ของฟอร์มสาธารณะที่ผู้แจ้งไม่ได้กรอกไม่ควรโผล่เป็นช่องว่างในการ์ด) ค่าเริ่มต้น inline=false
 * (เรียงลงมาทีละบรรทัด) — เคยลองจัดเป็นตาราง 3 คอลัมน์ (inline=true) แล้วพบว่าจำนวนฟิลด์ที่มีค่าจริงไม่คงที่
 * (ฟิลด์ optional บางอันมีบางอันไม่มี) ทำให้แถวสุดท้ายเหลือ 1-2 ช่องค้างเยื้องขวาดูไม่เป็นระเบียบทุกครั้งที่
 * จำนวนไม่ลงตัวพอดี 3 — เรียงลงมาบรรทัดเดียวยาวกว่าแต่อ่านลำดับได้แน่นอนเสมอ ไม่มีวันเยื้อง
 */
export function discordFields(pairs: [string, string | null | undefined, boolean?][]): DiscordEmbedField[] {
  return pairs
    .filter((p): p is [string, string, boolean?] => !!p[1]?.trim())
    .map(([name, value, inline]) => ({ name, value: value.trim().slice(0, 1024), inline: inline ?? false }));
}

/**
 * ส่งข้อความเข้า Discord ผ่าน webhook (payload = content ธรรมดา หรือ embeds การ์ดมีกรอบ — ฟอร์มสาธารณะ
 * ทั้งหมดใช้ embeds เพื่อแยกแต่ละข้อความให้เห็นชัดในห้องแชท, digest รายวันยังใช้ content/embeds ของตัวเอง)
 * @param category ประเภทงาน (เช่น "it_support"/"his"/"crm"/"design"/"idea"/"loan"/"procurement") —
 *   มีค่าตั้งเฉพาะที่หน้า /settings/notify-channels ยิงเข้าห้องนั้นแทนช่องทางกลาง ไม่ส่ง/ไม่มีค่าตั้ง =
 *   ใช้ช่องทางกลางเหมือนเดิม (ดู resolveDiscordWebhook ใน notify-config.ts)
 */
export async function postDiscord(payload: { content?: string; embeds?: DiscordEmbed[] }, category?: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getNotifyConfig();
  const url = resolveDiscordWebhook(cfg, category);
  const logPrefix = category ? `[${category}] ` : "";
  if (!url) {
    // ไม่เคยตั้ง Discord เลย (ไม่มีทั้งห้องกลางและห้องเฉพาะ) = ช่องทางนี้ไม่ได้ใช้ ไม่ใช่ "ส่งไม่ออก" จึงไม่บันทึก
    // มีห้องอื่นตั้งไว้แต่หมวดนี้ไม่มีที่ไป = ข้อความหายจริง ต้องบันทึกให้เห็นในหน้าแจ้งเตือนและเชื่อมต่อ
    if (cfg.discordWebhookUrl || Object.keys(cfg.discordChannels).length > 0) await logNotify("discord", false, `${logPrefix}ยังไม่ได้ตั้งค่า Discord webhook`);
    return { ok: false, error: "ยังไม่ได้ตั้งค่า Discord webhook (ตั้งได้ที่หน้าตั้งค่า หรือ env DISCORD_WEBHOOK_URL)" };
  }
  // ส่งได้เฉพาะ webhook ของ Discord จริง — ค่าในฐานข้อมูลถูกแก้เป็น URL อื่นได้ (เช่นตอนที่ตารางยังเปิดผ่าน Data API)
  // แล้วระบบจะ POST เนื้อหาคำร้อง/ลิงก์อนุมัติออกไปที่นั่นเงียบ ๆ (blind SSRF + ข้อมูลรั่ว)
  if (!/^https:\/\/(?:discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\//.test(url)) {
    await logNotify("discord", false, `${logPrefix}ปฏิเสธการส่ง: webhook ไม่ใช่ที่อยู่ของ Discord`);
    return { ok: false, error: "webhook ไม่ใช่ที่อยู่ของ Discord" };
  }
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // allowed_mentions ว่าง = ไม่ ping ใครเลย — ข้อความบางส่วนมาจากผู้ใช้ (เช่น client error) ใส่ @everyone มาก็ไม่ดังทั้งห้อง
      body: JSON.stringify({ ...payload, allowed_mentions: { parse: [] } }),
    });
    // Discord ตอบ 204 No Content เมื่อสำเร็จ
    if (!r.ok && r.status !== 204) {
      const t = await r.text().catch(() => "");
      const error = `Discord HTTP ${r.status} ${t.slice(0, 200)}`;
      await logNotify("discord", false, `${logPrefix}${error}`);
      return { ok: false, error };
    }
    const logSummary = payload.content ?? payload.embeds?.[0]?.title ?? "ส่งข้อความ (embed) สำเร็จ";
    await logNotify("discord", true, `${logPrefix}${logSummary}`);
    return { ok: true };
  } catch (e) {
    const error = (e as Error).message;
    await logNotify("discord", false, `${logPrefix}${error}`);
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
    // ช่องทางที่ไม่ได้ตั้งค่า = ไม่ได้ใช้ ไม่บันทึกเป็น "ส่งไม่ออก" (เดิมบันทึกทุกรอบ กลบความล้มเหลวจริงในรายการ)
    // ตั้งไว้ครึ่งเดียว (มี token ไม่มี chat id หรือกลับกัน) = ตั้งใจใช้แต่ยังส่งไม่ได้ ยังบันทึก
    if (cfg.telegramBotToken || cfg.telegramChatId) await logNotify("telegram", false, "ยังไม่ได้ตั้งค่า Telegram bot token / chat id");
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

export type LineMessage =
  | { type: "text"; text: string }
  | { type: "flex"; altText: string; contents: unknown };

async function lineRequest(path: "push" | "reply", body: unknown, channelAccessToken: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch(`https://api.line.me/v2/bot/message/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${channelAccessToken}` },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const t = await r.text().catch(() => "");
      return { ok: false, error: `LINE HTTP ${r.status} ${t.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ส่งข้อความหา LINE user คนหนึ่งโดยตรง (push) — กินโควตาข้อความฟรีของ LINE OA ต่อเดือน ใช้เฉพาะตอน
 * "เริ่ม" แจ้งขั้นอนุมัติใหม่เท่านั้น (ดู access-request-line.ts) ส่วนข้อความยืนยันหลังกดปุ่มใช้
 * replyLine() แทนเสมอ (ตอบกลับ webhook event ด้วย replyToken — ฟรี ไม่กินโควตา)
 */
export async function pushLine(userId: string, messages: LineMessage[]): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getNotifyConfig();
  if (!cfg.lineChannelAccessToken) {
    await logNotify("line", false, "ยังไม่ได้ตั้งค่า LINE Channel Access Token");
    return { ok: false, error: "ยังไม่ได้ตั้งค่า LINE Channel Access Token" };
  }
  const r = await lineRequest("push", { to: userId, messages }, cfg.lineChannelAccessToken);
  await logNotify("line", r.ok, r.ok ? "ส่งข้อความสำเร็จ" : (r.error ?? "ผิดพลาด"));
  return r;
}

/** ตอบกลับ webhook event (postback กดปุ่ม / ข้อความผูกบัญชี) ด้วย replyToken — ฟรี ไม่กินโควตา push */
export async function replyLine(replyToken: string, messages: LineMessage[]): Promise<{ ok: boolean; error?: string }> {
  const cfg = await getNotifyConfig();
  if (!cfg.lineChannelAccessToken) return { ok: false, error: "ยังไม่ได้ตั้งค่า LINE Channel Access Token" };
  return lineRequest("reply", { replyToken, messages }, cfg.lineChannelAccessToken);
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
 * หมวดที่ digest ต้องส่ง — มาจาก registry ที่เดียว (src/lib/alerts/registry.ts)
 *
 * เดิมลิสต์นี้เขียนซ้ำไว้ที่นี่ ต้องไล่อัปเดตเองทุกครั้งที่เพิ่มหมวดใน alerts.ts
 * แล้วก็ลืมจริง ๆ (บั๊กเดิม: alerts.ts มี 13 หมวด แต่ digest ส่งแค่ 6 ที่เหลือเห็นได้เฉพาะเปิด /alerts เอง)
 * ตอนนี้ `surfaces` ใน registry เป็นตัวตัดสิน เพิ่มหมวดใหม่แล้ว digest ได้ไปเองอัตโนมัติ
 */
const DIGEST_SECTIONS = categoriesFor("digest");

/**
 * throttleDigest = หมวดนับถอยหลังไกล ๆ (ประกัน/สัญญา/ใบอนุญาตที่เหลือเวลาเป็นเดือน)
 * ส่งเฉพาะวันที่แตะเกณฑ์ใน policy.escalationDays (ค่าเริ่มต้น 90/60/30/14/7/3/1) แทนที่จะส่งรายการเดิมซ้ำทุกวันนาน 90 วันจนเป็น noise
 * ส่วนหมวดที่ค้างอยู่ตอนนี้ (เกินกำหนด/ของหมด/ตามหาตัวไม่เจอ) ส่งทุกวันจนกว่าจะมีคนแก้
 */
function digestSection(a: Alerts, s: (typeof DIGEST_SECTIONS)[number], p: PolicySettings): AlertItem[] {
  const items = a[s.key] as AlertItem[];
  return s.throttleDigest ? throttleSlowAlert(items, p.escalationDays) : items;
}

function digestTotal(a: Alerts, p: PolicySettings): number {
  return DIGEST_SECTIONS.reduce((s, sec) => s + digestSection(a, sec, p).length, 0);
}

/** สร้าง embed สรุป alert สำหรับ Discord — คืน null ถ้าไม่มีอะไรต้องเตือน */
export function formatAlertsDigest(a: Alerts, p: PolicySettings): { embeds: DiscordEmbed[] } | null {
  if (digestTotal(a, p) === 0 && a.notInspected === 0) return null;
  const body = [
    ...DIGEST_SECTIONS.map((s) => section(alertDigestLabel(s, p.alertWindows), digestSection(a, s, p))),
    a.notInspected > 0 ? `**🗓️ ยังไม่ตรวจ PM ปีนี้: ${a.notInspected} เครื่อง**` : "",
  ].filter(Boolean).join("\n\n");
  const description = body.length > 4000 ? body.slice(0, 3990) + "\n…" : body;
  const base = siteBase();
  return {
    embeds: [{
      title: `🔔 สรุปแจ้งเตือน Nexus · ด่วน ${a.urgentCount} รายการ`,
      url: base ? `${base}/alerts` : undefined,
      description,
      color: 0x22c55e,
    }],
  };
}

/** เนื้อหาเดียวกับ formatAlertsDigest แต่เป็นข้อความล้วน (ไม่มี ** หรือ [text](url)) — ใช้กับ Telegram ที่ไม่เปิด parse_mode */
export function formatAlertsDigestText(a: Alerts, p: PolicySettings): string | null {
  if (digestTotal(a, p) === 0 && a.notInspected === 0) return null;
  const plainSection = (label: string, items: AlertItem[], max = 6): string => {
    if (items.length === 0) return "";
    const shown = items.slice(0, max).map((i) => `• ${i.name} — ${i.sub}`).join("\n");
    const more = items.length > max ? `\n…และอีก ${items.length - max} รายการ` : "";
    return `${label} (${items.length})\n${shown}${more}`;
  };
  const body = [
    ...DIGEST_SECTIONS.map((s) => plainSection(alertDigestLabel(s, p.alertWindows), digestSection(a, s, p))),
    a.notInspected > 0 ? `🗓️ ยังไม่ตรวจ PM ปีนี้: ${a.notInspected} เครื่อง` : "",
  ].filter(Boolean).join("\n\n");
  const base = siteBase();
  const header = `🔔 สรุปแจ้งเตือน Nexus · ด่วน ${a.urgentCount} รายการ${base ? `\n${base}/alerts` : ""}`;
  const full = `${header}\n\n${body}`;
  return full.length > 4000 ? full.slice(0, 3990) + "\n…" : full;
}
