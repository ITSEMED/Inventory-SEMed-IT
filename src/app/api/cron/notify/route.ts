import { NextRequest, NextResponse } from "next/server";
import { getAlerts } from "@/lib/alerts";
import { postDiscord, formatAlertsDigest } from "@/lib/notify";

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

  try {
    const alerts = await getAlerts();
    const payload = formatAlertsDigest(alerts);
    if (!payload) return NextResponse.json({ success: true, sent: false, reason: "no alerts" });
    const r = await postDiscord(payload);
    if (!r.ok) return NextResponse.json({ success: false, error: r.error }, { status: 500 });
    return NextResponse.json({ success: true, sent: true, urgent: alerts.urgentCount });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "notify failed" },
      { status: 500 }
    );
  }
}
