import type { LeaveType } from "@prisma/client";

/** รหัสแผนกที่นับเป็น "ทีมไอที" — seed data มี 2 แถวที่เข้าข่าย (10xx สารสนเทศ, 50xx เทคโนโลยีสารสนเทศ) */
export const IT_DEPARTMENT_CODES = ["10xx", "50xx"];

export const MAX_SKILL_LEVEL = 5;
export const MIN_SKILLS = 3;

export const LEAVE_QUOTAS: Record<LeaveType, number> = {
  annual: 6,
  personal: 3,
  sick: 30,
  other: 5,
};

export const LEAVE_LABELS: Record<LeaveType, string> = {
  annual: "ลาพักร้อน",
  personal: "ลากิจ",
  sick: "ลาป่วย",
  other: "ลาส่วนตัว",
};

export const LEAVE_TYPES: LeaveType[] = ["annual", "personal", "sick", "other"];

/** น้ำหนักคะแนนรวม: ทักษะ 70 + วินัยการลา 30 */
export const SCORE_WEIGHTS = { skill: 70, attendance: 30 } as const;
/** วันลาแบบไม่แจ้งล่วงหน้าที่หักคะแนนวินัยเต็ม 30 คะแนน */
export const UNPLANNED_DAYS_FOR_ZERO_ATTENDANCE = 8;

export const GRADE_THRESHOLDS = [
  { min: 90, grade: "MASTER" },
  { min: 78, grade: "ADVANCE" },
  { min: 62, grade: "STANDARD" },
  { min: 0, grade: "DEVELOPING" },
] as const;
