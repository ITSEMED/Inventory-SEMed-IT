import { NextRequest, NextResponse } from "next/server";
import { getAlerts } from "@/lib/alerts";
import { postDiscord, postTelegram, formatAlertsDigest, formatAlertsDigestText } from "@/lib/notify";
import { cleanupAgentComputersRetention } from "@/lib/agent-computers/retention";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Triggered by Vercel Cron (see vercel.json) — ส่งสรุป alert เข้า Discord รายวัน.
 * Fail-closed ด้วย CRON_SECRET (Vercel Cron ส่ง Bearer ให้อัตโนมัติเมื่อตั้ง env นี้).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // ทำความสะอาดข้อมูลเก่าของ Agent Computers ก่อน — แยก try/catch ของตัวเอง เพราะเป็นแค่งาน
  // housekeeping ไม่ควรทำให้การแจ้งเตือน Discord/Telegram รายวันพังไปด้วยถ้าลบไม่สำเร็จ
  try {
    await cleanupAgentComputersRetention();
  } catch {
    // เงียบไว้ — ลองใหม่พรุ่งนี้ ไม่ใช่เรื่องเร่งด่วน
  }

  try {
    const alerts = await getAlerts();
    const discordPayload = formatAlertsDigest(alerts);
    const telegramText = formatAlertsDigestText(alerts);
    if (!discordPayload && !telegramText) return NextResponse.json({ success: true, sent: false, reason: "no alerts" });
    // ยิงทั้งสองช่องทางพร้อมกัน — ช่องไหนไม่ได้ตั้งค่าไว้จะคืน ok:false เงียบๆ (เห็นได้ในตารางประวัติการส่ง) ไม่ทำให้อีกช่องพลอยไม่ส่ง
    const [discordResult, telegramResult] = await Promise.all([
      discordPayload ? postDiscord(discordPayload) : Promise.resolve(null),
      telegramText ? postTelegram(telegramText) : Promise.resolve(null),
    ]);
    if (discordResult && !discordResult.ok && telegramResult && !telegramResult.ok) {
      return NextResponse.json({ success: false, error: `Discord: ${discordResult.error} · Telegram: ${telegramResult.error}` }, { status: 500 });
    }
    return NextResponse.json({ success: true, sent: true, urgent: alerts.urgentCount, discord: discordResult?.ok ?? null, telegram: telegramResult?.ok ?? null });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "notify failed" },
      { status: 500 }
    );
  }
}
