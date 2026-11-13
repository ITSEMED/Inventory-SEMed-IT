import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { getAlerts, ALERT_QUERY_CAP } from "@/lib/alerts";
import { postDiscord, postTelegram, formatAlertsDigest, formatAlertsDigestText } from "@/lib/notify";
import { getPolicy } from "@/lib/policy/policy-server";
import { cleanupAgentComputersRetention } from "@/lib/agent-computers/retention";
import { syncM365Licenses } from "@/lib/m365-sync";
import { deactivateDueResignedLogins } from "@/lib/employees/offboard";
import { prisma } from "@/lib/prisma";
import { runSignageDaily } from "@/lib/signage/signage-daily";
import { ALERT_CATEGORIES } from "@/lib/alerts/registry";
import { planReap, listsFromAlerts } from "@/lib/alerts/reaper";
import type { Alerts } from "@/lib/alerts";

/**
 * กวาด ack ที่ไม่มี alert รองรับแล้วทิ้ง — ทำให้ "หายแล้วกลับมาเหมือนเดิม" เตือนใหม่ได้จริง
 * (ลายนิ้วมือเงื่อนไขจับเคสนั้นไม่ได้) และทำให้ตาราง alert_acks อยู่ระดับหลักร้อยแถวตลอดไป
 */
async function reapAlertAcks(alerts: Alerts): Promise<number> {
  const { keepKeys, skipCategories } = planReap({
    lists: listsFromAlerts(alerts as unknown as Record<string, unknown>, ALERT_CATEGORIES.map((c) => c.key)),
    suppressed: alerts.suppressed,
    cap: ALERT_QUERY_CAP,
  });
  const r = await prisma.alertAck.deleteMany({
    where: { alertKey: { notIn: keepKeys }, category: { notIn: skipCategories } },
  });
  return r.count;
}

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Triggered by Vercel Cron (see vercel.json) — ส่งสรุป alert เข้า Discord รายวัน.
 * Fail-closed ด้วย CRON_SECRET (Vercel Cron ส่ง Bearer ให้อัตโนมัติเมื่อตั้ง env นี้).
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // ทำความสะอาดข้อมูลเก่าของ Agent Computers ก่อน — แยก try/catch ของตัวเอง เพราะเป็นแค่งาน
  // housekeeping ไม่ควรทำให้การแจ้งเตือน Discord/Telegram รายวันพังไปด้วยถ้าลบไม่สำเร็จ
  try {
    await cleanupAgentComputersRetention();
  } catch {
    // เงียบไว้ — ลองใหม่พรุ่งนี้ ไม่ใช่เรื่องเร่งด่วน
  }

  // sync license จาก Microsoft 365 — เกาะ cron ตัวนี้เพราะ Vercel แผนฟรีจำกัด cron ไว้ 2 ตัว/โปรเจกต์
  // และใช้เต็มโควตาแล้ว (backup + notify) แยก try/catch เองเหมือน housekeeping ตัวอื่น: sync พังต้องไม่
  // ทำให้ digest รายวันไม่ส่ง
  try {
    await syncM365Licenses();
  } catch {
    // เงียบไว้ — ลองใหม่พรุ่งนี้ ไม่ใช่เรื่องเร่งด่วน
  }

  // ปิดบัญชีของพนักงานที่ตั้งวันลาออกล่วงหน้าไว้แล้วถึงวันแล้ว (หน้าต่างลาออก — lib/employees/offboard.ts)
  // cron นี้รัน 08:00 น. เวลาไทย = ปิดตอนเช้าของวันพ้นสภาพ ตามที่หน้าต่างบอกผู้ใช้
  try {
    await deactivateDueResignedLogins();
  } catch (e) {
    console.error("deactivate resigned logins failed:", (e as Error).message);
  }

  // error_logs (src/lib/error-log.ts) เก็บ 90 วัน — ข้อมูลไล่ปัญหา ไม่ใช่ข้อมูลธุรกิจ
  try {
    await prisma.errorLog.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 90 * 86400000) } } });
  } catch (e) {
    console.error("error log cleanup failed:", (e as Error).message);
  }

  // งานรายวันของจอประชาสัมพันธ์ (src/lib/signage/signage-daily.ts): ลบสื่อหมดอายุ+ไฟล์ · ล้างรหัสผูกจอ · ป้ายควรใช้กล่อง · ไฟล์กำพร้า
  // พังต้องไม่ทำให้ digest ไม่ส่ง
  try {
    await runSignageDaily(new Date());
  } catch (e) {
    console.error("signage daily failed:", (e as Error).message);
  }

  try {
    const alerts = await getAlerts();
    // แยก try/catch — เป็นงาน housekeeping ไม่ควรทำให้ digest รายวันไม่ส่ง
    let reaped = 0;
    // เดิม catch เงียบสนิท — reaper พังต่อเนื่องได้โดยไม่มีสัญญาณอะไรเลย ทั้งที่ ALERT_QUERY_CAP
    // (src/lib/alerts.ts) ตั้งใจพึ่งพาว่า reaper ทำงานอยู่เพื่อไม่ให้ ack เก่าค้างบัง alert ใหม่
    try { reaped = await reapAlertAcks(alerts); } catch (e) { console.error("alert ack reap failed:", (e as Error).message); }
    const policy = await getPolicy();
    const discordPayload = formatAlertsDigest(alerts, policy);
    const telegramText = formatAlertsDigestText(alerts, policy);
    if (!discordPayload && !telegramText) return NextResponse.json({ success: true, sent: false, reason: "no alerts", reaped });
    // ยิงทั้งสองช่องทางพร้อมกัน — ช่องไหนไม่ได้ตั้งค่าไว้จะคืน ok:false เงียบๆ (เห็นได้ในตารางประวัติการส่ง) ไม่ทำให้อีกช่องพลอยไม่ส่ง
    const [discordResult, telegramResult] = await Promise.all([
      discordPayload ? postDiscord(discordPayload, "digest") : Promise.resolve(null),
      telegramText ? postTelegram(telegramText) : Promise.resolve(null),
    ]);
    if (discordResult && !discordResult.ok && telegramResult && !telegramResult.ok) {
      return NextResponse.json({ success: false, error: `Discord: ${discordResult.error} · Telegram: ${telegramResult.error}` }, { status: 500 });
    }
    // แค่บันทึกว่า "แจ้งไปล่าสุดเมื่อไหร่" ให้คนดู /stock เห็น — ไม่แตะ isSent เพราะ
    // syncLowStockAlert (actions/stock.ts) ใช้ isSent:false กันการสร้างแถวซ้ำตอนของยังต่ำกว่าจุดสั่งซื้ออยู่
    // ตั้ง isSent:true จะทำให้รอบถัดไปคิดว่าไม่มีแถวเดิม แล้วสร้างซ้ำไปเรื่อยๆ (ดูคอมเมนต์ในไฟล์นั้น)
    if ((discordResult?.ok || telegramResult?.ok) && alerts.lowStock.length > 0) {
      try {
        await prisma.alertNotification.updateMany({
          where: { stockItemId: { in: alerts.lowStock.map((s) => s.id) }, alertType: "low_stock", isSent: false },
          data: { sentAt: new Date() },
        });
      } catch { /* ไม่ใช่เรื่องเร่งด่วน — digest ส่งสำเร็จไปแล้ว ไม่ควรทำให้ response พังเพราะจุดนี้ */ }
    }
    return NextResponse.json({ success: true, sent: true, urgent: alerts.urgentCount, reaped, discord: discordResult?.ok ?? null, telegram: telegramResult?.ok ?? null });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "notify failed" },
      { status: 500 }
    );
  }
}
