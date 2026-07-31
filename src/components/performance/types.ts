import type { LeaveType } from "@prisma/client";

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
  skillLevels: Record<number, number>; // skillId -> level 0-5
  leaveEntries: BoardLeaveEntry[];
};
