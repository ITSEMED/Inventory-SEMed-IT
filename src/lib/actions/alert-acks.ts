"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { validateAckInput } from "@/lib/alerts/ack-key";
import { ALERT_CATEGORY_BY_KEY, type AlertCategoryKey } from "@/lib/alerts/registry";

export type AckResult = { success: boolean; error?: string };

/**
 * ทุกหน้าที่แสดง alert อ่านจาก getCachedAlerts() ซึ่ง revalidate ทุก 120 วินาที
 * ถ้าไม่ล้าง tag ตรงนี้ กดปิดเตือนแล้วรายการจะยังค้างบนจอไปอีก 2 นาที
 */
function revalidateAlerts() {
  revalidateTag("dashboard-alerts");
  revalidatePath("/alerts");
  revalidatePath("/today");
  revalidatePath("/dashboard");
}

function parseDate(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * รับทราบ/พักการแจ้งเตือนหนึ่งรายการ
 *
 * `alertKey` + `conditionHash` มาจากตัว alert เอง (เติมโดย applyAcks ใน src/lib/alerts.ts)
 * ไม่ได้ประกอบใหม่ที่นี่ — ถ้าประกอบเองจะต้องคัดลอกกติกา bucket มาไว้สองที่แล้วเพี้ยนกันแน่นอน
 *
 * กติกา countdown/state บังคับที่นี่ **ไม่ใช่ที่ UI** (validateAckInput เป็น pure มีเทสต์คุม)
 */
export async function ackAlert(input: {
  alertKey: string;
  category: AlertCategoryKey;
  conditionHash: string;
  /** ISO date · null = รับทราบไม่มีกำหนด (อนุญาตเฉพาะหมวดนับถอยหลัง) */
  snoozeUntil?: string | null;
  reason?: string;
}): Promise<AckResult> {
  try {
    const op = await requireCap("alert:ack");
    const meta = ALERT_CATEGORY_BY_KEY[input.category];
    if (!meta) return { success: false, error: "ไม่รู้จักหมวดแจ้งเตือนนี้" };
    if (!input.alertKey || !input.conditionHash) return { success: false, error: "ข้อมูลแจ้งเตือนไม่ครบ" };
    // กันรหัสข้ามหมวด (เช่นส่ง category=warranty มาพร้อม alertKey ของ noOwner เพื่อเลี่ยงกฎ state)
    if (!input.alertKey.startsWith(`${input.category}:`)) return { success: false, error: "รหัสแจ้งเตือนไม่ตรงกับหมวด" };

    const snoozeUntil = parseDate(input.snoozeUntil);
    if (input.snoozeUntil && !snoozeUntil) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    const reason = (input.reason ?? "").trim();

    const check = validateAckInput(input.category, snoozeUntil, reason, new Date());
    if (!check.ok) return { success: false, error: check.error };

    await prisma.alertAck.upsert({
      where: { alertKey: input.alertKey },
      create: {
        alertKey: input.alertKey, category: input.category, conditionHash: input.conditionHash,
        snoozeUntil, reason: reason || null, ackedByEmail: op.email,
      },
      update: {
        // เงื่อนไขอาจเปลี่ยนไปแล้วตั้งแต่ ack ครั้งก่อน — เขียนทับด้วยค่าปัจจุบันเสมอ
        conditionHash: input.conditionHash, category: input.category,
        snoozeUntil, reason: reason || null, ackedByEmail: op.email, ackedAt: new Date(),
      },
    });

    await logAudit({
      entity: "alert", entityRef: input.alertKey, action: "update", byEmail: op.email,
      summary: snoozeUntil
        ? `พักการแจ้งเตือนถึง ${snoozeUntil.toISOString().slice(0, 10)}${reason ? ` · ${reason}` : ""}`
        : `รับทราบไม่มีกำหนด (${meta.title})`,
    });

    revalidateAlerts();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ยกเลิกการรับทราบ/พัก — ให้รายการกลับมาเตือนทันที */
export async function unackAlert(alertKey: string): Promise<AckResult> {
  try {
    const op = await requireCap("alert:ack");
    await prisma.alertAck.deleteMany({ where: { alertKey } });
    await logAudit({ entity: "alert", entityRef: alertKey, action: "update", byEmail: op.email, summary: "ยกเลิกการพักการแจ้งเตือน" });
    revalidateAlerts();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
