import type { LeaveType } from "@prisma/client";
import type { RatingRow } from "@/lib/performance/ratings";

export type BoardLeaveEntry = {
  id: number;
  type: LeaveType;
  date: string; // YYYY-MM-DD
  days: number;
  note: string | null;
  planned: boolean;
};

export type BoardSkill = {
  id: number;
  key: string;
  label: string;
  sortOrder: number;
};

export type BoardEmployee = {
  id: number;
  fullName: string;
  jobTitle: string | null;
  departmentName: string | null;
  photoUrl: string | null;
  clipUrl: string | null;
  /** เฟรมแรกของคลิป (JPG) — โชว์แทนจอดำก่อนวิดีโอโหลดเฟรมจริงทัน */
  clipPosterUrl: string | null;
  /** สีประจำตัว #rrggbb ที่หาจากคลิป — null = ใช้สีสำรองตามลำดับในทีม (ดู accentProps ใน accent.ts) */
  clipAccent: string | null;
  /** สีที่เลือกเอง #rrggbb — ทับ clipAccent · null = อัตโนมัติจากคลิป */
  accentColor: string | null;
  skillLevels: Record<number, number>; // skillId -> level 0-5
  leaveEntries: BoardLeaveEntry[];
  /** คะแนนจากผู้แจ้งที่ให้ในปีที่ดูอยู่ (ใหม่สุดก่อน) — แสดงอย่างเดียว ไม่นับเข้าคะแนนรวม */
  ratings: RatingRow[];
  /** งานที่ปิด/ส่งมอบแล้วในปีนั้นที่ผู้แจ้งให้คะแนนได้ — ตัวหารของ "ผู้แจ้งให้คะแนนกี่ %" */
  ratableClosedCount: number;
};
