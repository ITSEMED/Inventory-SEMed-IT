import { createHash } from "node:crypto";
import { ALERT_CATEGORY_BY_KEY, type AlertCategoryKey } from "./registry";
import { alertBucket } from "@/lib/utils/alert-throttle";

/**
 * รหัสสังเคราะห์ + ลายนิ้วมือของ alert ที่ถูก "รับทราบ/พักไว้"
 *
 * alert ทุกตัวคำนวณสดจาก DB (src/lib/alerts.ts) ตาราง `alert_acks` จึงเป็น **ชั้นกลบ**
 * ไม่ใช่แหล่งข้อมูลของ alert — ไฟล์นี้คือกติกาว่าอันไหนกลบอันไหน
 *
 * ⚠️ ห้ามใส่ Prisma/IO ลงมา ไฟล์นี้ต้องเขียนเทสได้โดยไม่ต้องมี DB (มันคือจุดที่พลาดง่ายที่สุดของเฟสนี้)
 */

/** state alert พักได้สูงสุดกี่วัน — ปิดถาวรไม่ได้ เพราะเท่ากับซ่อนการละเมิด integrity ตลอดกาล */
export const MAX_STATE_SNOOZE_DAYS = 30;
/** countdown พักได้ยาวกว่า แต่ยังต้องมีเพดาน กัน typo ปี พ.ศ. กลายเป็นปิดไป 500 ปี */
export const MAX_COUNTDOWN_SNOOZE_DAYS = 365;

/**
 * `<category>:<entity>:<pk>` และต่อท้าย `:b<bucket>` เฉพาะหมวดนับถอยหลัง
 *
 * - `pk` ต้องเป็น **PK ของตาราง** ห้ามใช้ assetId/ticketNo — พวกนั้นเป็นรหัสที่คนแก้ได้
 * - bucket ทำให้ "กดรับทราบตอนเหลือ 90 วัน" ไม่กลบตอนเหลือ 30 วัน คือสิ่งที่ทำให้ปิดเตือนแล้วยังปลอดภัย
 * - `bnone` = ยังไม่แตะเกณฑ์ไหนเลย แยกรหัสไว้ต่างหาก ไม่ให้ไปชนกับ bucket จริง
 */
export function buildAlertKey(category: AlertCategoryKey, entityId: number, days: number | null | undefined): string {
  const meta = ALERT_CATEGORY_BY_KEY[category];
  const base = `${category}:${meta.entity}:${entityId}`;
  if (meta.kind !== "countdown") return base;
  const b = alertBucket(days);
  return `${base}:b${b ?? "none"}`;
}

/**
 * ลายนิ้วมือของเงื่อนไขที่ทำให้เตือน — ต่อประกันแล้ว/เลื่อน ETA แล้ว ค่านี้เปลี่ยน ack เดิมหมดผลทันที
 * ผู้เรียกเป็นคนกำหนดว่าอะไรคือ "เงื่อนไขของใบนี้" (ดู conditionParts ใน alerts.ts)
 */
export function conditionHash(parts: string): string {
  return createHash("sha256").update(parts).digest("hex");
}

export type AckRecord = { conditionHash: string; snoozeUntil: Date | null };

/** ack ใบนี้กลบ alert อยู่หรือเปล่า ณ เวลานี้ */
export function isSuppressed(ack: AckRecord | undefined | null, currentHash: string, now: Date): boolean {
  if (!ack) return false;
  // เงื่อนไขเปลี่ยนไปแล้ว = คนละปัญหากับที่เคยรับทราบ ต้องเตือนใหม่
  if (ack.conditionHash !== currentHash) return false;
  if (ack.snoozeUntil === null) return true;
  return ack.snoozeUntil.getTime() > now.getTime();
}

export type AckValidation = { ok: true } | { ok: false; error: string };

/**
 * กติกาการปิดเตือน — **บังคับที่ server action ไม่ใช่ที่ UI**
 *
 * countdown (ประกัน/แบต/SIM/สัญญา) ปิดถาวรได้เพราะ "ถาวร" มีขอบเขตในตัว: มันกลับมาเองที่เกณฑ์ถัดไป
 * state (ไม่มีเจ้าของ/เกินกำหนด/ของหมด) ปิดถาวรไม่ได้ ต้องพักเป็นช่วงและบอกเหตุผลเสมอ
 */
export function validateAckInput(
  category: AlertCategoryKey, snoozeUntil: Date | null, reason: string, now: Date,
): AckValidation {
  const meta = ALERT_CATEGORY_BY_KEY[category];
  if (!meta) return { ok: false, error: "ไม่รู้จักหมวดแจ้งเตือนนี้" };

  if (snoozeUntil !== null) {
    if (snoozeUntil.getTime() <= now.getTime()) return { ok: false, error: "วันที่พักต้องเป็นอนาคต" };
    const max = meta.kind === "state" ? MAX_STATE_SNOOZE_DAYS : MAX_COUNTDOWN_SNOOZE_DAYS;
    if (snoozeUntil.getTime() - now.getTime() > max * 86400000) {
      return { ok: false, error: `พักได้ไม่เกิน ${max} วัน` };
    }
  }

  if (meta.kind === "state") {
    if (snoozeUntil === null) {
      return { ok: false, error: "รายการที่ค้างอยู่ปิดถาวรไม่ได้ ต้องระบุวันที่จะกลับมาเตือน" };
    }
    if (!reason.trim()) return { ok: false, error: "ต้องระบุเหตุผลที่พักการแจ้งเตือน" };
  }

  return { ok: true };
}
