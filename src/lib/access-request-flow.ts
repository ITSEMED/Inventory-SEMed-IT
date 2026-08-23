import type {
  AccessApproverKind,
  AccessRequestKind,
  AccessRequestStatus,
  AccessStepDecision,
  AccessStepMode,
} from "@prisma/client";

/**
 * ตรรกะขั้นตอนของคำขอสิทธิ์ใช้งานระบบ (FM-IT-01/FM-IT-10) — pure ไม่มี Prisma/IO
 * ยึดหลักเดียวกับ budget-project-flow.ts/procurement-flow.ts: **ไม่เขียนทับเวลาที่เคยประทับไว้**
 * และเดินสายอนุมัติทีละขั้นเท่านั้น (ห้ามข้าม)
 *
 * จุดที่ต่างจากสองไฟล์นั้น: ที่นี่ "ใครกดได้" ไม่ใช่แค่ capability เดียว — มี 4 แบบผู้อนุมัติ
 * (department_head / capability / app_user / employee) และกดได้สองทาง (ล็อกอิน / ลิงก์เฉพาะกิจ)
 * ดู canDecideStep ด้านล่าง — เป็นจุดเดียวในระบบที่ต้อง "ไม่ใช่กุญแจผี" สำหรับ admin เพราะมันคือ
 * แก่นของลายเซ็น ISO: แอดมินยกเลิกใบได้ แต่เซ็นแทนกรรมการผู้จัดการไม่ได้
 */

// ── snapshot จาก template ตอนยื่น ──────────────────────────────────────────

export type TemplateStepLike = {
  stepNo: number;
  label: string;
  approverKind: AccessApproverKind;
  capability: string | null;
  appUserId: number | null;
  employeeId: number | null;
  printedName: string | null;
  printedTitle: string | null;
  mode: AccessStepMode;
  allowMagicLink: boolean;
};

/** template → payload สำหรับ createMany(AccessRequestStep) — decision เริ่มที่ pending เสมอ */
export function snapshotTemplateStep(t: TemplateStepLike) {
  return {
    stepNo: t.stepNo,
    label: t.label,
    approverKind: t.approverKind,
    capability: t.capability,
    appUserId: t.appUserId,
    employeeId: t.employeeId,
    printedName: t.printedName,
    printedTitle: t.printedTitle,
    mode: t.mode,
    allowMagicLink: t.allowMagicLink,
    decision: "pending" as AccessStepDecision,
  };
}

// ── ใครกดขั้นนี้ได้ ─────────────────────────────────────────────────────────

export type DecideStep = {
  stepNo: number;
  decision: AccessStepDecision;
  approverKind: AccessApproverKind;
  capability: string | null;
  mode: AccessStepMode;
  allowMagicLink: boolean;
  /** เป้าหมายที่ resolve แล้ว — app_user: AppUser.id ของ step · employee/department_head: Employee.id
   *  (department_head resolve จาก AccessRequest.supervisorEmployeeId ?? Department.headEmployeeId
   *  ที่ชั้น IO ก่อนเรียกฟังก์ชันนี้ ไม่ใช่หน้าที่ของ pure logic — ดู access-request-approvers.ts) */
  approverEmployeeId: number | null;
  approverAppUserId: number | null;
};

export type DecideActor = {
  email: string | null;
  employeeId: number | null;
  appUserId: number | null;
  /** capability ที่ actor มีจริง (คำนวณจาก RolePermission แล้ว รวม admin ที่ได้ทุก cap อยู่แล้ว —
   *  ไม่ใช่ที่นี่ที่ต้องรู้จัก "admin" เป็นพิเศษ ตรวจแค่ว่ามี cap ที่ระบุจริงหรือไม่) */
  caps: ReadonlySet<string>;
  /** ทางที่ใช้กด — "app" ล็อกอินปกติ · "link" ลิงก์เฉพาะกิจ (ต้องมี tokenStepNo ตรงกับ step.stepNo) */
  via: "app" | "link";
  tokenStepNo: number | null;
};

export type DecideResult = { ok: true } | { ok: false; reason: string };

export function canDecideStep(input: {
  step: DecideStep;
  priorSteps: DecideStep[];
  requestStatus: AccessRequestStatus;
  approve: boolean;
  actor: DecideActor;
}): DecideResult {
  const { step, priorSteps, requestStatus, approve, actor } = input;

  if (requestStatus !== "pending") {
    return { ok: false, reason: "คำขอนี้ไม่ได้อยู่ระหว่างการอนุมัติแล้ว" };
  }
  if (step.decision !== "pending") {
    return { ok: false, reason: "ขั้นนี้ถูกตัดสินใจไปแล้ว — แก้ไขไม่ได้" };
  }
  if (priorSteps.some((s) => s.decision !== "approved")) {
    return { ok: false, reason: "ขั้นก่อนหน้ายังไม่อนุมัติครบ — ต้องเดินสายอนุมัติทีละขั้น" };
  }
  if (step.mode === "sign_only" && !approve) {
    return { ok: false, reason: "ขั้นนี้เป็นการลงนามรับทราบเท่านั้น ไม่มีตัวเลือกไม่อนุมัติ" };
  }
  if (actor.via === "link") {
    // เปิดลิงก์กดได้เลยไม่ต้องยืนยันตัวตนซ้ำ (ตกลงกับผู้ใช้แล้ว) — แต่ต้องเป็นลิงก์ของขั้นนี้เท่านั้น
    // และขั้นต้องอนุญาตให้ออกลิงก์ไว้ตั้งแต่แรก (ป้องกันกรณีแก้ template ปิด allowMagicLink ภายหลัง
    // แต่โทเคนเก่ายังไม่หมดอายุ)
    if (actor.tokenStepNo !== step.stepNo) {
      return { ok: false, reason: "ลิงก์นี้ใช้อนุมัติขั้นนี้ไม่ได้" };
    }
    if (!step.allowMagicLink) {
      return { ok: false, reason: "ขั้นนี้ไม่อนุญาตให้อนุมัติผ่านลิงก์" };
    }
    return { ok: true };
  }

  // via "app" (ล็อกอิน) — ต้องยืนยันตัวตนตามชนิดผู้อนุมัติของขั้นนี้เป๊ะ ไม่มีทางลัดสำหรับแอดมิน
  switch (step.approverKind) {
    case "capability":
      if (!step.capability || !actor.caps.has(step.capability)) {
        return { ok: false, reason: "คุณไม่มีสิทธิ์อนุมัติขั้นนี้" };
      }
      return { ok: true };
    case "app_user":
      if (actor.appUserId == null || actor.appUserId !== step.approverAppUserId) {
        return { ok: false, reason: "คุณไม่ใช่ผู้อนุมัติที่กำหนดไว้สำหรับขั้นนี้" };
      }
      return { ok: true };
    case "employee":
    case "department_head":
      if (actor.employeeId == null || actor.employeeId !== step.approverEmployeeId) {
        return { ok: false, reason: "คุณไม่ใช่ผู้อนุมัติที่กำหนดไว้สำหรับขั้นนี้" };
      }
      return { ok: true };
    default:
      return { ok: false, reason: "ไม่รู้จักประเภทผู้อนุมัติของขั้นนี้" };
  }
}

// ── ประทับผลตัดสินใจ ────────────────────────────────────────────────────────

export type StepActorStamp = {
  via: "app" | "link";
  email: string | null;
  employeeId: number | null;
  name: string | null;
  title: string | null;
  ip: string | null;
  userAgent: string | null;
};

/** ไม่เขียนทับขั้นที่ตัดสินใจไปแล้ว (defense-in-depth — canDecideStep ควรกันไว้ก่อนแล้วชั้นบน) */
export function accessStepStamp(
  decision: "approved" | "rejected",
  existing: { decision: AccessStepDecision },
  actor: StepActorStamp,
  now: Date,
): Record<string, unknown> {
  if (existing.decision !== "pending") return {};
  return {
    decision,
    decidedAt: now,
    decidedByEmail: actor.email,
    decidedByEmployeeId: actor.employeeId,
    decidedByName: actor.name,
    decidedByTitle: actor.title,
    decidedVia: actor.via,
    decidedIp: actor.ip,
    decidedUserAgent: actor.userAgent,
  };
}

// ── สถานะรวมของใบ ───────────────────────────────────────────────────────────

/** derive จาก steps เฉพาะตอนใบยัง pending — สถานะอื่น (cancelled/provisioning/...) เป็น manual transition ไม่ให้ทับ */
export function computeRequestStatus(
  steps: { decision: AccessStepDecision }[],
  current: AccessRequestStatus,
): AccessRequestStatus {
  if (current !== "pending") return current;
  if (steps.some((s) => s.decision === "rejected")) return "rejected";
  if (steps.length > 0 && steps.every((s) => s.decision === "approved")) return "approved";
  return "pending";
}

/** ขั้นที่กำลังรอการตัดสินใจ (เรียงตาม stepNo) — null = ไม่มีขั้นค้าง (ครบ/ถูกตีกลับ/ยังไม่ยื่น) */
export function activeStepNo(steps: { stepNo: number; decision: AccessStepDecision }[]): number | null {
  const sorted = [...steps].sort((a, b) => a.stepNo - b.stepNo);
  return sorted.find((s) => s.decision === "pending")?.stepNo ?? null;
}

export type AccessStepState = "done" | "active" | "todo" | "rejected";

/** ตัวติดตามขั้น — ขั้นหลังจุดที่ถูกตีกลับกลายเป็น "todo" ค้างตลอดไป (สายอนุมัติหยุดเดินแล้ว ไม่ใช่ "รอ") */
export function buildAccessSteps(
  steps: { stepNo: number; label: string; decision: AccessStepDecision }[],
): { key: string; label: string; state: AccessStepState }[] {
  const sorted = [...steps].sort((a, b) => a.stepNo - b.stepNo);
  const rejectedIdx = sorted.findIndex((s) => s.decision === "rejected");
  const activeIdx = rejectedIdx === -1 ? sorted.findIndex((s) => s.decision === "pending") : -1;
  return sorted.map((s, i) => {
    let state: AccessStepState;
    if (s.decision === "approved") state = "done";
    else if (s.decision === "rejected") state = "rejected";
    else if (rejectedIdx !== -1 && i > rejectedIdx) state = "todo";
    else if (i === activeIdx) state = "active";
    else state = "todo";
    return { key: String(s.stepNo), label: s.label, state };
  });
}

/** อนุมัติแล้วขึ้นไป (approved/provisioning/completed) หรือจบแบบปิดใบ (rejected/cancelled) → แก้เนื้อใบไม่ได้
 *  แก้ได้เฉพาะตอน draft/pending (ก่อนมีใครตัดสินใจขั้นแรก) */
export function isRequestLocked(status: AccessRequestStatus): boolean {
  return status !== "draft" && status !== "pending";
}

export function canProvision(status: AccessRequestStatus): boolean {
  return status === "approved" || status === "provisioning";
}

export function provisionProgress(tasks: { doneAt: Date | null }[]): { done: number; total: number; complete: boolean } {
  const total = tasks.length;
  const done = tasks.filter((t) => t.doneAt != null).length;
  return { done, total, complete: total > 0 && done === total };
}

const KIND_LABEL: Record<AccessRequestKind, string> = {
  grant: "ขอสิทธิ์ใช้งานระบบ",
  modify: "แก้ไขสิทธิ์ใช้งานระบบ",
  revoke: "ยกเลิกสิทธิ์ใช้งานระบบ",
};

/** ป้ายชื่อตามชนิดคำขอ — ใช้แสดงผลฝั่ง UI (ตัว generate เลขที่จริงอยู่ที่ access-request-no.ts) */
export function accessRequestKindLabel(kind: AccessRequestKind): string {
  return KIND_LABEL[kind];
}
