import type { FlowStepState, FlowTone } from "@/components/ui/flow-tracker";

/**
 * ขั้นตอนของใบงานช่างเข้าซ่อมบำรุง (on-site)
 *
 * pure ไม่มี React/prisma — ทดสอบได้ตรง ๆ เหมือน loan-timeline.ts
 *
 * ⚠️ สถานะใน DB มีแค่ 3 ค่า (open/completed/cancelled) ซึ่งน้อยเกินกว่าจะบอกความคืบหน้าได้จริง
 * จึงอ่านความคืบหน้าจาก "ข้อมูลที่ถูกกรอกจริง" แทน: วันที่นัด → ลายเซ็นช่าง → ปิดงาน
 * ห้ามเดาเวลาที่ไม่มีในฐานข้อมูล — ขั้นไหนไม่มีวัน ให้ส่ง at เป็น null แล้วให้ UI บอกว่าไม่ได้บันทึก
 */

export type MaintenanceTimelineInput = {
  status: "open" | "completed" | "cancelled";
  /** วันที่บันทึกใบงานเข้าระบบ */
  createdAt: string | Date;
  /** วันที่นัดช่างเข้าหน้างาน */
  visitDate: string | Date;
  /** วันจบงานจริง — อาจต่างจาก visitDate ถ้าต้องมาหลายรอบ */
  completedDate?: string | Date | null;
  /** เวลาที่ช่างคนแรกเซ็นรับงาน (null = ยังไม่มีใครเซ็น) */
  firstSignedAt?: string | Date | null;
  /** จำนวนช่างที่เซ็นแล้ว — ใช้บอกว่ามาหลายรอบ */
  signerCount?: number;
};

export type MaintenanceStep = {
  key: "created" | "onsite" | "signed" | "done";
  label: string;
  state: FlowStepState;
  /** เวลาจริงของขั้นนั้น — null = ไม่มีบันทึก */
  at: Date | null;
};

const asDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  const d = typeof v === "string" ? new Date(v) : v;
  return isNaN(d.getTime()) ? null : d;
};

/** วันนัดถึงแล้วหรือยัง — เทียบแบบวันต่อวัน เพราะ visitDate เก็บเป็น DATE ไม่มีเวลา */
function visitDayReached(visitDate: Date | null, now: Date): boolean {
  if (!visitDate) return false;
  const v = new Date(visitDate.getFullYear(), visitDate.getMonth(), visitDate.getDate());
  const n = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return v.getTime() <= n.getTime();
}

export function buildMaintenanceSteps(input: MaintenanceTimelineInput, now: Date = new Date()): MaintenanceStep[] {
  const created = asDate(input.createdAt);
  const visit = asDate(input.visitDate);
  const signed = asDate(input.firstSignedAt);
  const completed = asDate(input.completedDate);
  const isDone = input.status === "completed";
  const isCancelled = input.status === "cancelled";

  // ใบที่ยกเลิก: หยุดนิ่งตรงที่ทำไปแล้ว ไม่มีขั้นไหนเป็น "กำลังทำ" อีก
  const reached = [
    true,
    isDone || visitDayReached(visit, now),
    isDone || signed != null,
    isDone,
  ];

  const labels: MaintenanceStep["label"][] = ["บันทึกใบงาน", "ช่างเข้าทำงาน", "เซ็นรับงาน", "เสร็จสิ้น"];
  const keys: MaintenanceStep["key"][] = ["created", "onsite", "signed", "done"];
  const times: (Date | null)[] = [created, visit, signed, completed ?? (isDone ? visit : null)];

  return keys.map((key, i) => {
    let state: FlowStepState;
    if (!reached[i]) state = "todo";
    // ขั้นสุดท้ายที่ถึงแล้วคือขั้นที่กำลังทำอยู่ — ยกเว้นใบที่ยกเลิก (ไม่มีอะไรกำลังทำ)
    else if (isCancelled) state = "done";
    // ขั้นสุดท้ายไม่มีขั้นถัดไปให้เทียบ — ถ้าถึงแล้วแปลว่าจบ
    else state = (reached[i + 1] ?? true) ? "done" : "active";
    return { key, label: labels[i], state, at: times[i] };
  });
}

export function maintenanceTone(status: MaintenanceTimelineInput["status"]): FlowTone {
  if (status === "completed") return "done";
  if (status === "cancelled") return "dead";
  return "pending";
}

export function maintenanceHeadline(input: MaintenanceTimelineInput, now: Date = new Date()): string {
  if (input.status === "completed") return "ปิดงานเรียบร้อย — ลงอะไหล่และค่าใช้จ่ายครบแล้ว";
  if (input.status === "cancelled") return "ใบงานนี้ถูกยกเลิก — หยุดที่ขั้นที่ทำไปแล้ว";
  const visit = asDate(input.visitDate);
  if (!visitDayReached(visit, now)) return "นัดช่างไว้แล้ว — ยังไม่ถึงวันเข้าหน้างาน";
  if ((input.signerCount ?? 0) === 0) return "ถึงวันนัดแล้ว — รอช่างเข้าหน้างานและเซ็นรับงาน";
  return "ช่างเซ็นรับงานแล้ว — รอลงอะไหล่/ค่าใช้จ่ายให้ครบก่อนปิดงาน";
}
