import type { FlowStepState, FlowTone } from "@/components/ui/flow-tracker";
import { HOLD_REASON_TH, formatDuration, totalOnSiteMinutes, type HoldReason } from "@/lib/utils/visit-round";

/**
 * ขั้นตอนของใบงานช่างเข้าซ่อมบำรุง (on-site)
 *
 * pure ไม่มี React/prisma — ทดสอบได้ตรง ๆ เหมือน loan-timeline.ts
 *
 * ⚠️ สถานะใน DB มีแค่ 3 ค่า (open/completed/cancelled) ซึ่งน้อยเกินกว่าจะบอกความคืบหน้าได้จริง
 * จึงอ่านความคืบหน้าจาก "รอบที่ช่างเข้าจริง" แทน — 1 ใบงานมีได้หลายรอบ (งาน 3 วัน = 3 รอบ)
 * ห้ามเดาเวลาที่ไม่มีในฐานข้อมูล — ขั้นไหนไม่มีวัน ให้ส่ง at เป็น null แล้วให้ UI บอกว่าไม่ได้บันทึก
 */

export type TimelineRound = {
  roundNo: number;
  visitDate: string | Date;
  scheduledTime?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  technicianName?: string | null;
  outcome: "done" | "hold";
  holdReason?: HoldReason | null;
  holdNote?: string | null;
  signedAt?: string | Date | null;
};

export type MaintenanceTimelineInput = {
  status: "open" | "completed" | "cancelled";
  /** วันที่บันทึกใบงานเข้าระบบ */
  createdAt: string | Date;
  /** วันจบงานจริง — อาจต่างจากรอบแรกถ้าต้องมาหลายรอบ */
  completedDate?: string | Date | null;
  /** รอบที่ช่างเข้า เรียงหรือไม่เรียงก็ได้ ฟังก์ชันจัดเรียงตาม roundNo ให้เอง */
  rounds: TimelineRound[];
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

const byRoundNo = (rounds: TimelineRound[]) => [...rounds].sort((a, b) => a.roundNo - b.roundNo);

/** วันนัดถึงแล้วหรือยัง — เทียบแบบวันต่อวัน เพราะ visitDate เก็บเป็น DATE ไม่มีเวลา */
function dayReached(d: Date | null, now: Date): boolean {
  if (!d) return false;
  const v = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const n = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return v.getTime() <= n.getTime();
}

export function buildMaintenanceSteps(input: MaintenanceTimelineInput, now: Date = new Date()): MaintenanceStep[] {
  const rounds = byRoundNo(input.rounds);
  const first = rounds[0];
  const created = asDate(input.createdAt);
  const firstVisit = asDate(first?.visitDate);
  // "ช่างมาแล้ว" = มีรอบไหนที่เข้าจริงหรือเซ็นแล้ว ไม่ใช่แค่ถึงวันนัด
  const anyStarted = rounds.some((r) => !!r.startTime || !!r.signedAt);
  const firstSigned = rounds.map((r) => asDate(r.signedAt)).find((d) => d != null) ?? null;
  const completed = asDate(input.completedDate);
  const isDone = input.status === "completed";
  const isCancelled = input.status === "cancelled";

  const reached = [
    true,
    isDone || anyStarted || dayReached(firstVisit, now),
    isDone || firstSigned != null,
    isDone,
  ];

  const labels = ["บันทึกใบงาน", "ช่างเข้าทำงาน", "เซ็นรับงาน", "เสร็จสิ้น"];
  const keys: MaintenanceStep["key"][] = ["created", "onsite", "signed", "done"];
  const lastVisit = asDate(rounds[rounds.length - 1]?.visitDate);
  const times: (Date | null)[] = [created, firstVisit, firstSigned, completed ?? (isDone ? lastVisit : null)];

  return keys.map((key, i) => {
    let state: FlowStepState;
    if (!reached[i]) state = "todo";
    // ใบที่ยกเลิก: หยุดนิ่งตรงที่ทำไปแล้ว ไม่มีขั้นไหนเป็น "กำลังทำ" อีก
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

/**
 * ประโยคบนแถบหัว — ต้องบอก "ต้องทำอะไรต่อ" ไม่ใช่แค่ชื่อสถานะ
 * เคสที่สำคัญที่สุดคือใบที่ค้างข้ามวัน: ต้องบอกทันทีว่าค้างเพราะอะไร ไม่งั้นต้องเลื่อนไปอ่านทีละรอบ
 */
export function maintenanceHeadline(input: MaintenanceTimelineInput, now: Date = new Date()): string {
  if (input.status === "completed") {
    const spent = formatDuration(totalOnSiteMinutes(input.rounds));
    const n = input.rounds.length;
    return n > 1
      ? `ปิดงานเรียบร้อย — ช่างเข้า ${n} รอบ${spent ? ` รวม ${spent}` : ""}`
      : `ปิดงานเรียบร้อย${spent ? ` — ใช้เวลา ${spent}` : ""}`;
  }
  if (input.status === "cancelled") return "ใบงานนี้ถูกยกเลิก — หยุดที่ขั้นที่ทำไปแล้ว";

  const rounds = byRoundNo(input.rounds);
  const last = rounds[rounds.length - 1];
  if (!last) return "ยังไม่มีรอบเข้างาน";

  // รอบล่าสุดปิดไปแล้วแบบ "ค้าง" = รอนัดรอบถัดไป — เป็นเหตุผลที่ใบนี้ยังเปิดอยู่
  const lastDone = !!last.endTime || !!last.signedAt;
  if (lastDone && last.outcome === "hold") {
    const why = last.holdReason ? HOLD_REASON_TH[last.holdReason] : null;
    const detail = last.holdReason === "other" ? last.holdNote?.trim() : why;
    return `รอบที่ ${last.roundNo} ยังไม่จบ — ค้างเพราะ${detail ?? "ไม่ได้ระบุ"} · ต้องนัดช่างเข้ามาอีกรอบ`;
  }

  const lastDate = asDate(last.visitDate);
  if (!dayReached(lastDate, now)) {
    const at = last.scheduledTime ? ` เวลา ${last.scheduledTime}` : "";
    return `นัดช่างไว้แล้ว — รอบที่ ${last.roundNo}${at} ยังไม่ถึงวัน`;
  }
  if (!last.startTime && !last.signedAt) return `ถึงวันนัดรอบที่ ${last.roundNo} แล้ว — รอช่างเข้าหน้างาน`;
  return "ช่างเซ็นรับงานแล้ว — รอลงอะไหล่/ค่าใช้จ่ายให้ครบก่อนปิดงาน";
}
