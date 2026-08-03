import type { ProcurementStatus, ProcurementItemStatus } from "@prisma/client";
import { PROC_STEPS } from "@/lib/procurement";

/**
 * ตรรกะขั้นตอนของคำขอเบิกอุปกรณ์ — pure ไม่มี Prisma/IO
 *
 * 🐛 บั๊กที่ไฟล์นี้เกิดมาเพื่อแก้: ดรอปดาวน์เปลี่ยนสถานะเรียก `setProcStatus()` ซึ่ง `update`
 * แค่คอลัมน์ `status` เฉย ๆ ส่วน `verifyRequest()`/`approveRequest()` ที่เขียนเวลาครบถ้วน
 * ไม่เคยถูกเรียกจาก UI เลย → `verified_at`/`approved_at`/`ordered_at` เป็น 0 ทั้งตาราง
 */

export type ProcStampable = {
  verifiedAt?: Date | null;
  approvedAt?: Date | null;
  orderedAt?: Date | null;
};

/**
 * ค่าที่ต้องเขียนเพิ่มเมื่อเปลี่ยนเข้าสถานะนี้ — คืน `{}` ถ้าไม่มีอะไรต้องบันทึก
 *
 * **ไม่เขียนทับของเดิม** โดยตั้งใจ: ย้อนสถานะกลับไปกลับมาต้องไม่รีเซ็ตเวลาที่เคยตรวจจริง
 * (เหตุการณ์นั้นเกิดขึ้นไปแล้ว การกดปุ่มย้อนไม่ได้ทำให้มันไม่เคยเกิด)
 */
export function procurementStamp(
  next: ProcurementStatus,
  existing: ProcStampable,
  now: Date,
  byEmail: string | null,
): Record<string, unknown> {
  if (next === "verified" && !existing.verifiedAt) return { verifiedAt: now, verifiedByEmail: byEmail };
  if (next === "approved" && !existing.approvedAt) return { approvedAt: now, approvedByEmail: byEmail };
  if (next === "ordered" && !existing.orderedAt) return { orderedAt: now };
  return {};
}

/**
 * สถานะ → ขั้นบนตัวติดตาม
 * `approved`/`received` เป็นสถานะจาก flow เก่า ยุบเข้า "รอสั่งของ" เพื่อไม่ให้ขั้นหาย
 */
const STEP_INDEX: Record<ProcurementStatus, number> = {
  requested: 0, verified: 1, approved: 2, ordered: 2, received: 2, issued: 3, rejected: 0, cancelled: 0,
};

export type ProcStepState = "done" | "active" | "todo";
export type ProcStep = { key: string; label: string; state: ProcStepState };

/** ใบที่ปิดแบบไม่ได้ของ — หยุดที่ขั้นที่ทำไปแล้ว ไม่มีขั้นไหนเป็น "กำลังรอ" อีก */
const DEAD: ProcurementStatus[] = ["rejected", "cancelled"];

/**
 * ขั้นที่ผ่านแล้ว = done · **ขั้นถัดไป** = active (คือ "กำลังรอสิ่งนี้")
 * ยึดโมเดลเดียวกับ buildLoanSteps เพื่อให้สองหน้าอ่านออกเหมือนกัน
 */
export function buildProcSteps(req: { status: ProcurementStatus }): ProcStep[] {
  const dead = DEAD.includes(req.status);
  const cur = STEP_INDEX[req.status];
  const finished = req.status === "issued";

  return PROC_STEPS.map((s, i) => {
    const state: ProcStepState = dead
      ? i <= cur ? "done" : "todo"
      : i <= cur ? "done"
      : !finished && i === cur + 1 ? "active"
      : "todo";
    return { key: s.key, label: s.label, state };
  });
}

export type ProcItemSummary = {
  /** นับเฉพาะรายการที่ยังอยู่ในใบ (ไม่รวมที่ตัดออก) */
  total: number;
  issued: number;
  pending: number;
  awaitingStock: number;
  cancelled: number;
  pct: number;
  /** ความคืบหน้าเป็น "ชิ้น" — ต่างจากเป็น "รายการ" เมื่อมีการจ่ายบางส่วน */
  qtyIssued: number;
  qtyTotal: number;
};

/**
 * ความคืบหน้ารายรายการ — ใบเดียวมีหลายรายการเป็นเรื่องปกติ (2 จาก 6 ใบในระบบจริง)
 * ป้ายสถานะใบป้ายเดียวบอก "จ่ายแล้ว 2 จาก 5 รายการ · รอของ 1" ไม่ได้
 *
 * รายการที่ถูกตัดออกไม่นับเป็นตัวหาร — ไม่งั้นใบที่ตัดทิ้งครึ่งหนึ่งจะดูเหมือนงานค้างตลอดไป
 */
export function procItemSummary(items: { status: ProcurementItemStatus; quantity?: number; issuedQty?: number }[]): ProcItemSummary {
  const cancelled = items.filter((i) => i.status === "cancelled").length;
  const live = items.filter((i) => i.status !== "cancelled");
  const issued = live.filter((i) => i.status === "issued").length;
  const awaitingStock = live.filter((i) => i.status === "awaiting_stock").length;
  const pending = live.filter((i) => i.status === "pending").length;
  // นับเป็นชิ้นด้วย — ตั้งแต่จ่ายบางส่วนได้ "1 จาก 2 รายการ" ไม่ได้บอกว่าเหลือของอีกกี่ชิ้น
  const qtyTotal = live.reduce((n, i) => n + (i.quantity ?? 1), 0);
  const qtyIssued = live.reduce((n, i) => n + Math.min(i.issuedQty ?? (i.status === "issued" ? (i.quantity ?? 1) : 0), i.quantity ?? 1), 0);
  return {
    total: live.length,
    issued,
    pending,
    awaitingStock,
    cancelled,
    // แถบความคืบหน้ายึดชิ้นเป็นหลัก ละเอียดกว่าและตรงกับที่ผู้ใช้นับของจริง
    pct: qtyTotal === 0 ? 0 : (qtyIssued / qtyTotal) * 100,
    qtyIssued,
    qtyTotal,
  };
}
