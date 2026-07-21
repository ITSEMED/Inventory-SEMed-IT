import "server-only";
import type { Alerts, AlertItem } from "@/lib/alerts";

/** ส่งข้อความเข้า Discord ผ่าน webhook (payload = content หรือ embeds) */
export async function postDiscord(payload: { content?: string; embeds?: unknown[] }): Promise<{ ok: boolean; error?: string }> {
  const url = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!url) return { ok: false, error: "ยังไม่ได้ตั้งค่า DISCORD_WEBHOOK_URL" };
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    // Discord ตอบ 204 No Content เมื่อสำเร็จ
    if (!r.ok && r.status !== 204) {
      const t = await r.text().catch(() => "");
      return { ok: false, error: `Discord HTTP ${r.status} ${t.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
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
