/**
 * วันลาของผู้ให้บริการต่อช่องรับงาน — ค่าคงที่และฟังก์ชันล้วนที่ใช้ทั้ง server action, หน้าตั้งค่า (client)
 * และป้ายประกาศบนหน้าแจ้งปัญหา · ไฟล์ธรรมดา ห้ามมี "use server"/"use client"/"server-only"
 * (ไฟล์ "use server" export ได้เฉพาะ action — ค่าคงที่ต้องอยู่ที่นี่)
 *
 * การคำนวณเวลาทำการจริงอยู่ที่ business-hours.ts (`withStreamLeave`, `expandServiceLeaves`) ที่เดียว
 */
import type { LeavePart } from "@/lib/business-hours";

export const LEAVE_PARTS = ["full", "am", "pm"] as const satisfies readonly LeavePart[];
export const LEAVE_PART_LABELS: Record<LeavePart, string> = { full: "ทั้งวัน", am: "ครึ่งเช้า", pm: "ครึ่งบ่าย" };

export const LEAVE_REASONS = ["vacation", "sick", "personal", "training", "other"] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];
export const LEAVE_REASON_LABELS: Record<LeaveReason, string> = {
  vacation: "ลาพักร้อน",
  sick: "ลาป่วย",
  personal: "ลากิจ",
  training: "อบรม / ไปราชการ",
  other: "อื่น ๆ",
};

/** ช่วงยาวสุดต่อรายการ — กันพิมพ์ปีผิดแล้วนาฬิกาหยุดทั้งปีโดยไม่รู้ตัว */
export const LEAVE_MAX_DAYS = 60;

/** ชื่อที่แสดงของวันลางานกราฟิก (target = "design" — ไม่มีแถว RequestStream) */
export const DESIGN_LEAVE_NAME = "งานกราฟิก";

export type LeaveInput = {
  /** "stream" = ช่องรับงานคำร้อง (ใช้ streamId) · "design" = งานกราฟิก (streamId ต้องเป็น null) */
  target: "stream" | "design";
  streamId: number | null;
  /** "YYYY-MM-DD" ตามปฏิทินไทย */
  startDate: string;
  endDate: string;
  part: string;
  reason: string;
  note?: string | null;
  announce?: boolean;
};

/** "YYYY-MM-DD" → Date (UTC เที่ยงคืน = รูปแบบที่คอลัมน์ @db.Date เก็บ) · รูปแบบผิดคืน null */
export function parseLeaveDate(v: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((v ?? "").trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isFinite(d.getTime()) && d.getUTCDate() === Number(m[3]) ? d : null;
}

/** ตรวจค่าที่กรอก (ฝั่ง client แสดงใต้ช่อง และ server ตรวจซ้ำเสมอ) — คืนข้อความ error หรือ null */
export function validateLeaveInput(input: LeaveInput): string | null {
  if (input.target !== "design" && (input.target !== "stream" || !Number.isInteger(input.streamId) || (input.streamId ?? 0) <= 0)) return "เลือกช่องรับงาน";
  const a = parseLeaveDate(input.startDate);
  if (!a) return "เลือกวันที่เริ่มลา";
  const b = parseLeaveDate(input.endDate);
  if (!b) return "เลือกวันที่สิ้นสุด";
  if (b < a) return "วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม";
  const days = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
  if (days > LEAVE_MAX_DAYS) return `ลาได้ไม่เกิน ${LEAVE_MAX_DAYS} วันต่อรายการ — แยกเป็นหลายรายการถ้าจำเป็น`;
  if (!(LEAVE_REASONS as readonly string[]).includes(input.reason)) return "เลือกเหตุผล";
  if ((input.note ?? "").trim().length > 200) return "หมายเหตุยาวเกิน 200 ตัวอักษร";
  return null;
}

const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

/** "YYYY-MM-DD" หรือ Date (@db.Date) → ส่วนวัน/เดือน/ปีตามปฏิทิน (อ่านแบบ UTC เพราะคอลัมน์ date ไม่มีเวลา) */
function ymd(v: string | Date): { y: number; m: number; d: number; dow: number } {
  const t = typeof v === "string" ? parseLeaveDate(v) ?? new Date(NaN) : v;
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), dow: t.getUTCDay() };
}

/** "12–13 พ.ย. 69" · "22 ต.ค. 69" · "30 ต.ค.–2 พ.ย. 69" — ปี พ.ศ. 2 หลัก */
export function leaveRangeText(start: string | Date, end: string | Date): string {
  const a = ymd(start), b = ymd(end);
  const yy = (y: number) => String((y + 543) % 100).padStart(2, "0");
  if (a.y === b.y && a.m === b.m && a.d === b.d) return `${a.d} ${TH_MON[a.m]} ${yy(a.y)}`;
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${TH_MON[a.m]} ${yy(a.y)}`;
  if (a.y === b.y) return `${a.d} ${TH_MON[a.m]}–${b.d} ${TH_MON[b.m]} ${yy(a.y)}`;
  return `${a.d} ${TH_MON[a.m]} ${yy(a.y)}–${b.d} ${TH_MON[b.m]} ${yy(b.y)}`;
}

/** วันในสัปดาห์ของช่วง เช่น "พฤ.–ศ." หรือ "พ." */
export function leaveDowText(start: string | Date, end: string | Date): string {
  const a = ymd(start), b = ymd(end);
  const same = a.y === b.y && a.m === b.m && a.d === b.d;
  return same ? TH_DOW[a.dow] : `${TH_DOW[a.dow]}–${TH_DOW[b.dow]}`;
}

/** ข้อความสั้นของรายการวันลาหนึ่งรายการ (ใช้ใน audit log และข้อความ error) */
export function leaveLabel(r: { startDate: Date | string; endDate: Date | string; part: string; reason?: string }): string {
  const part = r.part === "am" || r.part === "pm" ? ` (${LEAVE_PART_LABELS[r.part]})` : "";
  const reason = r.reason && r.reason in LEAVE_REASON_LABELS ? ` · ${LEAVE_REASON_LABELS[r.reason as LeaveReason]}` : "";
  return `${leaveRangeText(r.startDate, r.endDate)}${part}${reason}`;
}
