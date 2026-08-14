import { formatDateTime } from "@/lib/utils";

export type LoanTimelineStatus = "requested" | "approved" | "picked_up" | "returned" | "cancelled";

export type LoanTimelineInput = {
  status: LoanTimelineStatus;
  createdAt: string;
  approvedAt: string | null;
  handoverAt: string | null;
  returnedAt: string | null;
};

export type LoanStepState = "done" | "active" | "todo";
export type LoanStep = { key: string; label: string; state: LoanStepState; hint?: string };

/** ลำดับขั้นของใบยืม — cancelled ไม่อยู่ในลำดับ (จบกลางทาง) */
export const LOAN_STEP_ORDER = ["requested", "approved", "picked_up", "returned"] as const;

/**
 * ป้ายเป็นคำกลาง ๆ เพราะขั้นเดียวกันถูกอ่านได้ทั้ง "ทำแล้ว" และ "กำลังรอ"
 * ("รับคืนแล้ว" จะผิดทันทีเมื่อขั้นนั้นยังเป็นสถานะกำลังรอ)
 */
const LABEL: Record<(typeof LOAN_STEP_ORDER)[number], string> = {
  requested: "ขอยืม",
  approved: "อนุมัติ",
  picked_up: "ส่งมอบ",
  returned: "รับคืน",
};

/**
 * คำนวณสถานะ 4 ขั้นของไทม์ไลน์ใบยืม — pure ไม่มี React/IO เพื่อเขียนเทสได้
 *
 * โมเดล: ขั้นที่ผ่านแล้ว = done · **ขั้นถัดไป** = active (คือ "กำลังรอสิ่งนี้" บอกได้ว่าต้องทำอะไรต่อ)
 * ยึดตามหน้าติดตามสาธารณะ loan-status-view.tsx เพื่อให้ใบเดียวกันหน้าตาตรงกันทั้งสองที่
 *
 * บั๊กเดิม: ไทม์ไลน์หลังบ้านมีแค่สองสถานะ (ผ่าน/ไม่ผ่าน) ขั้นที่ทำไปแล้วกับขั้นปัจจุบัน
 * จึงหน้าตาเหมือนกันเป๊ะ ทำให้ดูไม่ออกว่าตอนนี้ถึงไหน
 */
export function buildLoanSteps(loan: LoanTimelineInput): LoanStep[] {
  const isCancelled = loan.status === "cancelled";
  // "cancelled" ไม่อยู่ในลำดับขั้น indexOf จึงคืน -1 ซึ่งจะทำให้ทุกขั้นกลายเป็น "ยังไม่ถึง"
  // ทั้งที่ใบที่ถูกยกเลิกย่อมผ่านขั้น "ขอยืม" มาแล้วเสมอ (มี createdAt) → ยึด 0 เหมือน
  // REACHED.cancelled ในหน้าติดตามสาธารณะ
  const currentIndex = isCancelled ? 0 : LOAN_STEP_ORDER.indexOf(loan.status as (typeof LOAN_STEP_ORDER)[number]);
  const isFinished = loan.status === "returned";
  const dates: (string | null)[] = [loan.createdAt, loan.approvedAt, loan.handoverAt, loan.returnedAt];

  return LOAN_STEP_ORDER.map((key, i) => {
    // ใบที่ยกเลิก: ขั้นที่ทำไปแล้วยังนับว่าผ่าน แต่ไม่มีขั้นไหนเป็น "กำลังรอ" อีกต่อไป
    const state: LoanStepState = isCancelled
      ? i <= currentIndex ? "done" : "todo"
      : i <= currentIndex ? "done"
      : !isFinished && i === currentIndex + 1 ? "active"
      : "todo";

    // เดิมโชว์ "—" เมื่อผ่านขั้นแล้วแต่ไม่มีวันที่ ซึ่งอ่านไม่ออกว่าหมายถึงอะไร
    // ใบเก่าที่อนุมัติไปก่อนจะมีคอลัมน์ approvedAt (เพิ่มทีหลัง) ยังเป็น null จริง — ไม่ใช่บั๊ก แค่ไม่มีข้อมูลย้อนหลัง
    const raw = dates[i];
    const hint = raw ? formatDateTime(raw) : state === "done" ? "ไม่ได้บันทึกเวลา" : undefined;

    return { key, label: LABEL[key], state, hint };
  });
}
