import type { IdeaStatus } from "@prisma/client";
import { IDEA_TERMINAL_STATUSES, IDEA_STATUS_META } from "@/lib/idea/status";

/**
 * ตรรกะล้วน (ไม่แตะ Prisma) ของการเปลี่ยนสถานะไอเดีย — แยกออกจาก improvement-ideas.ts เพื่อให้เทสต์ได้
 * โดยไม่ต้องมี DB จริง (แพทเทิร์นเดียวกับ design-requests.pure.ts)
 *
 * เส้นทางที่อนุญาต (ตามที่ปักไว้ที่ T-B): new → reviewing → parked|rejected|promoted
 * - `parked` ไม่ใช่สถานะจบ ย้อนกลับไป reviewing ได้เสมอ
 * - `promoted` **ห้ามตั้งผ่านฟังก์ชันนี้เด็ดขาด** ต้องผ่าน promoteIdeaToProject() เท่านั้น (สร้าง
 *   BudgetProject คู่กันในธุรกรรมเดียว — เปลี่ยนแค่สถานะเฉยๆ จะทำให้ "promoted" ไม่มีโครงการผูกอยู่จริง)
 */
const ALLOWED_TRANSITIONS: Record<IdeaStatus, IdeaStatus[]> = {
  new: ["reviewing", "parked", "rejected"],
  reviewing: ["parked", "rejected"],
  parked: ["reviewing", "rejected"],
  rejected: [],
  promoted: [],
};

export function assessIdeaStatusTransition(current: IdeaStatus, target: IdeaStatus): string | null {
  if (current === target) return `สถานะนี้เป็น "${IDEA_STATUS_META[current].label}" อยู่แล้ว`;
  if (target === "promoted") return 'เปลี่ยนเป็น "ยกเป็นโครงการแล้ว" ตรงๆ ไม่ได้ ต้องกดปุ่ม "ยกเป็นโครงการ" เท่านั้น';
  if (IDEA_TERMINAL_STATUSES.includes(current)) {
    return `ไอเดียนี้ปิดเรื่องแล้ว (${IDEA_STATUS_META[current].label}) เปลี่ยนสถานะต่อไม่ได้`;
  }
  if (!ALLOWED_TRANSITIONS[current].includes(target)) {
    return `เปลี่ยนจาก "${IDEA_STATUS_META[current].label}" ไป "${IDEA_STATUS_META[target].label}" ไม่ได้โดยตรง`;
  }
  return null;
}

/** เผยแพร่ (published=true) ห้ามทำกับไอเดียที่ไม่ผ่านเด็ดขาด — ตามที่ปักไว้ที่ T-E */
export function assessPublishChange(status: IdeaStatus, nextPublished: boolean): string | null {
  if (nextPublished && status === "rejected") return "ไอเดียที่ไม่ผ่านแล้ว ห้ามเผยแพร่";
  return null;
}

export function isTerminalIdeaStatus(status: IdeaStatus): boolean {
  return IDEA_TERMINAL_STATUSES.includes(status);
}

/** เงื่อนไขยกเป็นโครงการ (T-F) — ยกได้จากทั้ง new/reviewing/parked (ไม่บังคับต้องผ่าน reviewing ก่อน
 *  เพราะบางไอเดียชัดเจนอยู่แล้วว่าทำแน่ ไม่จำเป็นต้องเสียเวลาพิจารณา) ทำไม่ได้เฉพาะสถานะจบเท่านั้น
 *  — แยกจาก assessIdeaStatusTransition โดยตั้งใจ เพราะฟังก์ชันนั้นบล็อก target="promoted" เสมอ
 *  (กันตั้งค่าตรงๆ ผ่าน setIdeaStatus) ใช้ฟังก์ชันนี้แทนตอนเช็คสิทธิ์กดปุ่ม "ยกเป็นโครงการ" */
export function assessPromoteEligibility(current: IdeaStatus): string | null {
  if (isTerminalIdeaStatus(current)) return `ไอเดียนี้ปิดเรื่องแล้ว (${IDEA_STATUS_META[current].label}) ยกเป็นโครงการไม่ได้`;
  return null;
}
