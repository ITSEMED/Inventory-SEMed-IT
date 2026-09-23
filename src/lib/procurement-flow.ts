import type { ProcurementStatus, ProcurementItemStatus } from "@prisma/client";
import { procColumnOf } from "@/lib/procurement";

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
 * เหลือแค่ "ตรวจของชำรุด" เพราะ approved/ordered ไม่มีทางตั้งได้แล้ว (2569-09-23 — การสั่งซื้ออยู่นอกระบบ)
 *
 * **ไม่เขียนทับของเดิม** โดยตั้งใจ: ย้อนสถานะกลับไปกลับมาต้องไม่รีเซ็ตเวลาที่เคยตรวจจริง
 */
export function procurementStamp(
  next: ProcurementStatus,
  existing: ProcStampable,
  now: Date,
  byEmail: string | null,
): Record<string, unknown> {
  if (next === "verified" && !existing.verifiedAt) return { verifiedAt: now, verifiedByEmail: byEmail };
  return {};
}

export type ProcStepState = "done" | "active" | "todo";
export type ProcStep = { key: string; label: string; state: ProcStepState };

type StepItem = { status: ProcurementItemStatus; quantity?: number; issuedQty?: number };

/**
 * ขั้นบนตัวติดตาม — **แหล่งเดียว** ทั้งหน้า IT และหน้าติดตามสาธารณะของผู้ขอ
 * ขั้น "รอของเข้า" โผล่เฉพาะใบที่เคย/กำลังรอของ (ใบที่มีของพร้อมจ่ายเลยไม่ต้องเห็นขั้นที่ไม่เกิดกับตัวเอง)
 * ขั้นที่ผ่านแล้ว = done · ขั้นถัดไป = active ("กำลังรอสิ่งนี้") · ใบที่ไม่อนุมัติ/ยกเลิก หยุดที่ขั้นที่ทำไปแล้ว
 */
export function buildProcSteps(req: { status: ProcurementStatus }, items: StepItem[] = []): ProcStep[] {
  const col = procColumnOf(req.status, items);
  const everAwaited = col === "awaiting" || items.some((i) => i.status === "awaiting_stock");
  const steps = [
    { key: "requested", label: "ส่งคำขอแล้ว" },
    { key: "review", label: req.status === "verified" ? "ตรวจของชำรุด" : "IT พิจารณา" },
    ...(everAwaited ? [{ key: "awaiting", label: "รอของเข้าคลัง" }] : []),
    { key: "issued", label: "จ่ายอุปกรณ์แล้ว" },
  ];
  const last = steps.length - 1;
  // ขั้นที่ "ทำเสร็จแล้ว" ล่าสุด
  const cur =
    col === "issued" ? last
    : col === "awaiting" ? 1
    : col === "rejected" ? 1
    : 0;
  const dead = col === "rejected";
  return steps.map((s, i) => ({
    ...s,
    state: i <= cur ? "done" : !dead && col !== "issued" && i === cur + 1 ? "active" : "todo",
  }));
}

export type ProcItemSummary = {
  /** นับเฉพาะรายการที่ยังอยู่ในใบ (ไม่รวมที่ตัดออก) */
  total: number;
  issued: number;
  pending: number;
  awaitingStock: number;
  cancelled: number;
  /** IT ไม่อนุมัติ — แยกจากตัดออก เพราะผู้ขอต้องรู้ว่า "ไม่ให้" ไม่ใช่ "ถอนเอง" */
  rejected: number;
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
  const rejected = items.filter((i) => i.status === "rejected").length;
  const live = items.filter((i) => i.status !== "cancelled" && i.status !== "rejected");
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
    rejected,
    // แถบความคืบหน้ายึดชิ้นเป็นหลัก ละเอียดกว่าและตรงกับที่ผู้ใช้นับของจริง
    pct: qtyTotal === 0 ? 0 : (qtyIssued / qtyTotal) * 100,
    qtyIssued,
    qtyTotal,
  };
}
