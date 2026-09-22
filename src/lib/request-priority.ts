/**
 * ตาราง "ประเมินร่วมสองแกน" ของคำร้อง — แหล่งเดียวของสูตร priority ทั้งระบบ
 *
 * ผู้แจ้งตอบ **ผลกระทบ** (งานเขาหยุดไหม — ข้อเท็จจริงของตัวเองที่เขาตอบถูกได้เสมอ)
 * IT ตอบ **โอกาสลาม** (ถ้าไม่แตะตอนนี้จะลาม/เลยเดดไลน์/ข้อมูลเสียหายไหม — ความเห็นวิชาชีพ)
 * `priority` = ช่องที่สองแกนตัดกัน ไม่ใช่ค่าที่ใครคนใดคนหนึ่งเลือกอีกต่อไป (ดู docs/adr/0018)
 *
 * ไฟล์นี้ต้องเป็น TypeScript ธรรมดา **ห้ามมี "use client" หรือ "server-only"** — ใช้ทั้งฝั่ง server
 * (actions, kpi) และฝั่งที่ประกอบแถวให้กระดาน (row-mapper.ts) เป็นฟังก์ชันล้วนไม่มี IO
 * (บทเรียนเดียวกับ business-hours.ts / work-pause.ts)
 */

import { type BusinessHoursConfig, addBusinessMinutes } from "@/lib/business-hours";

export type PriorityLevel = "low" | "medium" | "high";

const RANK: Record<PriorityLevel, number> = { low: 1, medium: 2, high: 3 };
const BY_RANK: Record<number, PriorityLevel> = { 1: "low", 2: "medium", 3: "high" };

/**
 * ตาราง 3x3 ที่ตกลงกับผู้ใช้เมื่อ 2569-09-21
 *
 *                 โอกาสลาม: ต่ำ    ปานกลาง   สูง
 *   ผลกระทบ สูง       ปานกลาง       สูง       สูง
 *          ปานกลาง      ต่ำ       ปานกลาง     สูง
 *          ต่ำ           ต่ำ        ต่ำ      ปานกลาง
 *
 * ค่าในตารางนี้ = **ค่าเฉลี่ยของสองแกนพอดี** โดยปัดเศษตามกฎ:
 *   มีแกนใดแกนหนึ่งเป็น "สูง" → ปัดขึ้น · ไม่มีแกนไหนเป็นสูงเลย → ปัดลง
 * เขียนเป็นสูตรแทนตาราง hardcode เพื่อให้กฎอธิบายตัวเองได้ และเทสต์ตรวจครบทั้ง 9 ช่องไว้แล้ว
 */
export function computePriority(impact: PriorityLevel, urgency: PriorityLevel | null | undefined): PriorityLevel {
  // urgency ยังไม่ประเมิน = ตีเป็น "ปานกลาง" ซึ่งให้ผลเท่ากับ impact ทุกช่องพอดี
  // (ใบที่ยังไม่มีใครใน IT แตะ จึงเดินตามเสียงผู้แจ้งล้วน ๆ ไม่ถูกความเห็นที่ยังไม่มีอยู่จริงถ่วง)
  const u = urgency ?? "medium";
  const sum = RANK[impact] + RANK[u];
  const anyHigh = impact === "high" || u === "high";
  const avg = sum / 2;
  const rank = anyHigh ? Math.ceil(avg) : Math.floor(avg);
  return BY_RANK[rank]!;
}

/** ป้ายของแกน "ผลกระทบ" — ถามผู้แจ้งว่างานเขาหยุดแค่ไหน ไม่ใช่ว่าเรื่องนี้ด่วนแค่ไหน */
export const IMPACT_META: Record<PriorityLevel, { label: string; hint: string }> = {
  high: { label: "สูง", hint: "ทำงานต่อไม่ได้เลย หรือกระทบหลายคน/ผู้รับบริการ" },
  medium: { label: "ปานกลาง", hint: "ยังทำงานได้แต่ช้าลง ต้องเลี่ยงไปทำวิธีอื่น" },
  low: { label: "ต่ำ", hint: "ยังทำงานได้ตามปกติ แค่ไม่สะดวก" },
};

/** ป้ายของแกน "โอกาสลาม" — ความเห็นของ IT หลังดูเรื่องแล้วเท่านั้น */
export const URGENCY_META: Record<PriorityLevel, { label: string; hint: string }> = {
  high: { label: "สูง", hint: "ลามต่อ / มีเดดไลน์ชัด / เสี่ยงข้อมูลเสียหาย" },
  medium: { label: "ปานกลาง", hint: "ไม่ลาม แต่ต้องทำในเร็ววัน" },
  low: { label: "ต่ำ", hint: "รอคิวได้ ไม่มีอะไรแย่ลงถ้ารอ" },
};

export const PRIORITY_LEVELS: readonly PriorityLevel[] = ["high", "medium", "low"];

/** อธิบายที่มาของ priority ให้คนอ่านเข้าใจว่าทำไมใบนี้ได้ระดับนี้ (ใช้บนหน้าใบ/tooltip) */
export function explainPriority(
  impact: PriorityLevel,
  urgency: PriorityLevel | null | undefined,
  priorityLabel: (p: PriorityLevel) => string
): string {
  const result = computePriority(impact, urgency);
  const u = urgency
    ? `โอกาสลาม "${URGENCY_META[urgency].label}" (IT)`
    : "โอกาสลาม: ยังไม่ประเมิน (ถือเป็นปานกลาง)";
  return `${priorityLabel(result)} ← ผลกระทบ "${IMPACT_META[impact].label}" (ผู้แจ้ง) × ${u}`;
}


/**
 * เส้นตาย "แก้ไขเสร็จ" พร้อมกฎ **เลื่อนฐาน** (ดู docs/adr/0018)
 *
 * ปกติ = `createdAt + SLA(ระดับปัจจุบัน)` · แต่ถ้าเวลานั้นผ่านไปแล้ว ณ ตอนที่ระดับถูกเปลี่ยน
 * ให้นับ SLA ใหม่จาก `priorityChangedAt` แทน
 *
 * จำเป็นเพราะถ้าไม่มีกฎนี้ ใบผลกระทบปานกลางที่ IT เปิดดูตอนชั่วโมงที่ 7 แล้วประเมินตรงไปตรงมาว่า
 * "อันนี้ลามแน่" จะกลายเป็นเกิน SLA ทันทีในวินาทีที่พูดความจริง → ไม่มีใครกล้ายกระดับอีกเลย
 * การ**ลดระดับ**ไม่เคยเข้าเงื่อนไขนี้ (เส้นตายใหม่ยาวกว่าเดิมเสมอ) จึงใช้หนีการเกินกำหนดไม่ได้
 *
 * ⚠️ ต้องเรียกจากที่นี่ที่เดียวทั้ง `row-mapper.ts` (กระดาน) และ `kpi/compute.ts` (รายงาน)
 * ถ้าจุดไหนคำนวณเองซ้ำ ธง "เกินกำหนด" บนจอกับตัวเลข KPI จะแยกจากกันเงียบ ๆ
 */
export function resolveDueDate(
  createdAt: Date,
  minutes: number,
  priorityChangedAt: Date | null | undefined,
  cfg: BusinessHoursConfig
): Date {
  const due = addBusinessMinutes(createdAt, minutes, cfg);
  if (priorityChangedAt && due.getTime() < priorityChangedAt.getTime()) {
    return addBusinessMinutes(priorityChangedAt, minutes, cfg);
  }
  return due;
}

/**
 * เส้นตาย "ตอบรับ" — **ไม่ใช้กฎเลื่อนฐานแบบเส้นแก้เสร็จ** เพราะการเลื่อนฐานจะกลบการรับเรื่องที่ช้าจริง
 * (ใบที่ไม่มีใครแตะ 5 ชั่วโมงแล้วค่อยมาประเมินเป็น "สูง" จะกลายเป็นตอบรับทันเวลาทันที ซึ่งผิด)
 *
 * มีกฎเดียวคือ **การเปลี่ยนระดับหลังจากรับเรื่องไปแล้ว ต้องไม่ย้อนไปทำให้การรับเรื่องนั้นสายขึ้นมา**
 * — ใบที่รับตอนนาทีที่ 45 ขณะเป็นปานกลาง (ทันเกณฑ์ 60 นาที) ต้องไม่กลายเป็นเกินเกณฑ์ย้อนหลังเพราะ
 * วันถัดมามีคนยกระดับเป็นสูง (เกณฑ์ 30 นาที) — คำตัดสินที่เกิดไปแล้วห้ามถูกเขียนใหม่
 */
export function respondDueDate(
  createdAt: Date,
  minutes: number,
  priorityChangedAt: Date | null | undefined,
  respondedAt: Date | null | undefined,
  cfg: BusinessHoursConfig
): Date {
  const due = addBusinessMinutes(createdAt, minutes, cfg);
  if (respondedAt && priorityChangedAt && priorityChangedAt.getTime() > respondedAt.getTime()) {
    return due.getTime() < respondedAt.getTime() ? respondedAt : due;
  }
  return due;
}
