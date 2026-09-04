import type { DesignRequestStatus } from "@prisma/client";

/**
 * ตรรกะล้วน (ไม่แตะ Prisma/เวลาปัจจุบันจากระบบ) ของกลไกหยุดนาฬิกา + การเปลี่ยนสถานะของ DesignRequest
 * แยกออกจาก design-requests.ts เพื่อให้เทสต์ได้โดยไม่ต้องมี DB จริง (แพทเทิร์นเดียวกับ
 * repair-requests.pure.ts / stream-config.ts mergeStreamSla)
 */

export type PauseInterval = { id: number; startedAt: Date; endedAt: Date | null };

/** ช่วง [a.startedAt, a.endedAt) คาบเกี่ยวกับ [b.startedAt, b.endedAt) ไหม — endedAt=null แปลว่าเปิดไม่มีที่สิ้นสุด */
export function intervalsOverlap(
  a: { startedAt: Date; endedAt: Date | null },
  b: { startedAt: Date; endedAt: Date | null }
): boolean {
  const FAR_FUTURE = 8640000000000000; // Date สูงสุดที่ JS แทนได้ — ใช้แทน "ไม่มีที่สิ้นสุด"
  const aEnd = a.endedAt?.getTime() ?? FAR_FUTURE;
  const bEnd = b.endedAt?.getTime() ?? FAR_FUTURE;
  return a.startedAt.getTime() < bEnd && b.startedAt.getTime() < aEnd;
}

/** หา interval ที่คาบเกี่ยวกับช่วงที่จะเขียน (ไม่นับตัวเอง ถ้ากำลังแก้ไข) — คืน id แรกที่ชนหรือ null */
export function findOverlappingPause(
  existing: PauseInterval[],
  candidate: { startedAt: Date; endedAt: Date | null },
  excludePauseId?: number
): number | null {
  for (const o of existing) {
    if (excludePauseId != null && o.id === excludePauseId) continue;
    if (intervalsOverlap(o, candidate)) return o.id;
  }
  return null;
}

/** กติกาการแก้ไข/บันทึกช่วงหยุดย้อนหลัง — คืนข้อความ error หรือ null ถ้าผ่าน */
export function validatePauseWindow(input: {
  startedAt: Date;
  endedAt: Date | null;
  requestCreatedAt: Date;
  now: Date;
}): string | null {
  if (Number.isNaN(input.startedAt.getTime())) return "เวลาเริ่มหยุดไม่ถูกต้อง";
  if (input.startedAt.getTime() < input.requestCreatedAt.getTime()) {
    return "เวลาเริ่มหยุดต้องไม่ก่อนวันที่สร้างคำร้อง";
  }
  if (input.startedAt.getTime() > input.now.getTime()) return "เวลาเริ่มหยุดต้องไม่อยู่ในอนาคต";
  if (input.endedAt) {
    if (Number.isNaN(input.endedAt.getTime())) return "เวลาสิ้นสุดไม่ถูกต้อง";
    if (input.endedAt.getTime() > input.now.getTime()) return "เวลาสิ้นสุดต้องไม่อยู่ในอนาคต";
    if (input.endedAt.getTime() <= input.startedAt.getTime()) return "เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม";
  }
  return null;
}

/** สถานะที่จบแล้ว แก้ไข/เปลี่ยนสถานะเพิ่มไม่ได้อีก */
export function isTerminalDesignStatus(status: DesignRequestStatus): boolean {
  return status === "delivered" || status === "cancelled";
}

/**
 * ตรวจว่าเปลี่ยนจากสถานะปัจจุบันไปสถานะที่ขอได้ไหม (สำหรับ updateDesignRequestStatus — เส้นทางทั่วไป
 * ไม่รวม waiting_info/delivered ที่ต้องผ่านฟังก์ชันเฉพาะเพราะมีผลข้างเคียงกับ interval)
 * คืนข้อความ error หรือ null ถ้าเปลี่ยนได้
 */
export function assessGenericStatusChange(
  current: DesignRequestStatus,
  target: DesignRequestStatus
): string | null {
  if (target === "waiting_info" || target === "delivered") {
    return "สถานะนี้ต้องเปลี่ยนผ่านปุ่มเฉพาะ (หยุดงาน/ส่งงาน) เท่านั้น";
  }
  // ออกจาก waiting_info ต้องผ่าน resumeDesignRequest เท่านั้น เพราะต้องปิด pause ที่เปิดค้างอยู่ใน
  // transaction เดียวกัน — ถ้าปล่อยให้ผ่านเส้นทางทั่วไป จะเปลี่ยนสถานะสำเร็จโดย pause ยังเปิดค้างอยู่
  // (ตัวเลขหยุดนาฬิกาของ G1 จะพองเกินจริงจนกว่าจะมีคนส่งงาน/ยกเลิกซึ่งไปปิดให้ทีหลัง)
  if (current === "waiting_info") {
    return "งานนี้กำลังหยุดรอข้อมูลอยู่ ต้องกด \"ทำงานต่อ\" ก่อนเปลี่ยนสถานะอื่น";
  }
  if (current === "new" && target !== "cancelled") {
    return "ต้องรับงาน (ยืนยันวันส่ง) ก่อนเปลี่ยนสถานะอื่น";
  }
  if (isTerminalDesignStatus(current)) {
    return "งานนี้จบแล้ว เปลี่ยนสถานะเพิ่มไม่ได้";
  }
  return null;
}

/** หยุดนาฬิกาได้ไหม — ต้องรับงานแล้ว (มี committedDueDate) ยังไม่จบงาน และยังไม่มีช่วงหยุดค้างอยู่ */
export function assessStartPause(input: {
  hasCommittedDueDate: boolean;
  status: DesignRequestStatus;
  hasOpenPause: boolean;
}): string | null {
  if (!input.hasCommittedDueDate) return "ต้องรับงาน (ยืนยันวันส่ง) ก่อนถึงจะหยุดนาฬิกาได้";
  if (isTerminalDesignStatus(input.status)) return "งานนี้จบแล้ว หยุดนาฬิกาไม่ได้";
  if (input.hasOpenPause) return 'มีช่วงหยุดที่ยังไม่ปิดอยู่แล้ว กด "ทำงานต่อ" ก่อนหยุดรอบใหม่';
  return null;
}
