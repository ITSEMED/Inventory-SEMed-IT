import type { LoanStatus } from "@prisma/client";

/**
 * กติกาการต่ออายุการยืม — pure ไม่มี Prisma/IO (บังคับที่ server action ไม่ใช่ที่ UI)
 *
 * เคสจริงที่ทำให้ต้องมีฟีเจอร์นี้: ยืม 1–2 ส.ค. แล้วงานไม่เสร็จทันวันที่ 2
 * ของเดิมทำได้อย่างเดียวคือปล่อยให้เลยกำหนดแล้วค้างเป็นรายการแดงไปเรื่อย ๆ
 */

/** ต่อได้ครั้งละไม่เกินกี่วันนับจากกำหนดเดิม — เพดานกัน typo (เช่นกรอกปี พ.ศ.) ไม่ใช่กฎธุรกิจ */
export const MAX_EXTENSION_DAYS = 90;

export type ExtensionCheck = { ok: true } | { ok: false; error: string };

export function validateExtension(input: {
  status: LoanStatus;
  currentEnd: Date;
  newEnd: Date;
  reason: string;
}): ExtensionCheck {
  const { status, currentEnd, newEnd, reason } = input;

  if (Number.isNaN(newEnd.getTime())) return { ok: false, error: "วันที่ไม่ถูกต้อง" };

  if (status === "returned") return { ok: false, error: "ใบนี้คืนของแล้ว ต่ออายุไม่ได้" };
  if (status === "cancelled") return { ok: false, error: "ใบนี้ถูกยกเลิกแล้ว ต่ออายุไม่ได้" };
  // ใบที่ยังไม่อนุมัติยังแก้ช่วงวันที่ในใบได้ตรง ๆ การต่ออายุจึงไม่ใช่เครื่องมือที่ถูกสำหรับขั้นนี้
  if (status !== "approved" && status !== "picked_up") {
    return { ok: false, error: "ใบที่ยังไม่อนุมัติ ให้แก้ช่วงวันที่ด้วย \"แก้ไขใบยืม\" แทนการต่ออายุ" };
  }

  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (day(newEnd) <= day(currentEnd)) return { ok: false, error: "วันกำหนดคืนใหม่ต้องหลังกำหนดเดิม" };
  if ((day(newEnd) - day(currentEnd)) / 86400000 > MAX_EXTENSION_DAYS) {
    return { ok: false, error: `ต่อได้ครั้งละไม่เกิน ${MAX_EXTENSION_DAYS} วัน` };
  }

  if (!reason.trim()) return { ok: false, error: "ต้องระบุเหตุผลที่ขอต่ออายุ" };

  return { ok: true };
}
