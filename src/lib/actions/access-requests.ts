"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth, getOperator } from "./_session";
import { logAudit } from "./audit";
import { createAccessRequestCore, type AccessRequestCreateInput } from "@/lib/access-request-create";
import { canDecideStep } from "@/lib/access-request-flow";
import { toDecideStep, buildAppActor } from "@/lib/access-request-approvers";
import { applyStepDecision } from "@/lib/access-request-decide";
import { getClientIp } from "@/lib/client-ip";
import { decrypt } from "@/lib/crypto";
import { unassignAndSoftDeleteEmployee } from "@/lib/employees/unassign";
import { getRequestStreamByCode } from "@/lib/stream-config";
import { dailyRequestPrefix, nextRequestSeq } from "@/lib/repair-request-no";
import { generateTrackToken } from "@/lib/track-token-server";
import { computePriority } from "@/lib/request-priority";
import { scheduleRefresh } from "@/lib/realtime/broadcast";

export type { AccessRequestCreateInput };

type ActionResult = { ok: boolean; error?: string };

function revalidate() {
  revalidatePath("/access-requests", "layout");
  // /access-requests ครอบด้วย unstable_cache — updateTag คู่กับ revalidatePath เสมอ
  updateTag(PAGE_CACHE_TAGS.accessRequests);
}

async function auditReq(id: number, action: "create" | "update" | "delete", summary: string, byEmail?: string | null) {
  const r = await prisma.accessRequest.findUnique({ where: { id }, select: { requestNo: true } });
  await logAudit({ entity: "access_request", entityId: id, entityRef: r?.requestNo ?? null, action, summary, byEmail });
}

/** IT คีย์คำขอแทน (source=internal) — พนักงานเดินมาบอก หรือคีย์ตามใบกระดาษเดิม */
export async function createAccessRequest(input: AccessRequestCreateInput) {
  const op = await requireCap("access:create");
  const r = await createAccessRequestCore(input, { source: "internal", createdByEmail: op.email, ipAddress: null });
  // หน้ารายการครอบด้วย unstable_cache (20 วิ) — ไม่ล้างตรงนี้ใบที่เพิ่งสร้างจะไม่โผล่ในรายการจนกว่าแคชหมดอายุ
  if (r.ok) revalidate();
  return r;
}

/** ผูกคำขอเข้ากับพนักงานจริงในทะเบียน (หรือปล่อยว่าง) — พนักงานใหม่มักยังไม่มีแถวใน Employee ตอนยื่น
 *  ถ้าไม่ผูกตอนรับเรื่อง รายงาน "คนออกแล้วสิทธิ์ยังไม่ปิด" (Phase 5) จะใช้ไม่ได้เพราะไม่รู้ว่าใครคือใคร */
export async function linkAccessRequestEmployee(requestId: number, employeeId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("access:update");
    const [req, emp] = await Promise.all([
      prisma.accessRequest.findUnique({ where: { id: requestId }, select: { requestNo: true } }),
      prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true, fullName: true } }),
    ]);
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    if (!emp) return { ok: false, error: "ไม่พบพนักงาน" };
    await prisma.accessRequest.update({ where: { id: requestId }, data: { employeeId } });
    await auditReq(requestId, "update", `ผูกคำขอเข้ากับพนักงาน: ${emp.fullName}`, op.email);
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้ชื่อ-นามสกุลผู้ขอหลังยื่นคำขอแล้ว — ฟอร์มสาธารณะเป็นช่องพิมพ์อิสระ พิมพ์ผิดได้ (เช่น สะกดชื่อ-
 *  นามสกุลผิด) และก่อนหน้านี้ระบบไม่มีทางแก้เลยนอกจากยกเลิก+ยื่นใหม่ — "ผูกพนักงาน" (linkAccessRequestEmployee
 *  ด้านบน) ไม่ช่วยเรื่องนี้ เพราะแค่ผูกไว้ track "คนออกแล้วสิทธิ์ยังไม่ปิด" ไม่ได้แก้ชื่อที่แสดง/พิมพ์บนใบ
 *  จริง (accessFormFields ดึง req.firstName/lastName ตรงๆ เสมอ ไม่แตะ employee ที่ผูกไว้) */
export async function updateAccessRequestName(input: {
  requestId: number;
  titlePrefix: string;
  firstName: string;
  lastName: string;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("access:update");
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    const titlePrefix = input.titlePrefix.trim();
    if (!firstName || !lastName) return { ok: false, error: "กรอกชื่อและนามสกุล" };
    const req = await prisma.accessRequest.findUnique({ where: { id: input.requestId }, select: { titlePrefix: true, firstName: true, lastName: true } });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    const before = `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
    const after = `${titlePrefix} ${firstName} ${lastName}`.trim();
    await prisma.accessRequest.update({ where: { id: input.requestId }, data: { titlePrefix: titlePrefix || null, firstName, lastName } });
    await auditReq(input.requestId, "update", `แก้ไขชื่อผู้ขอ: "${before}" → "${after}"`, op.email);
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้รายการระบบที่ขอหลังยื่นคำขอแล้ว — เคสจริง: ผู้ขอติ๊กมาหลายระบบแต่บางอันไม่จำเป็น หรือ IT รับเรื่อง
 *  ทางโทรศัพท์/กระดาษแล้วคีย์ผิด ก่อนหน้านี้ต้องยกเลิก+ยื่นใหม่เท่านั้น (เหมือน updateAccessRequestName)
 *  ล็อกไว้เฉพาะก่อนขั้นอนุมัติจบ — ใบที่อนุมัติ/ทำ provisioning ไปแล้วห้ามแก้ เพราะลายเซ็นที่ประทับไปแล้ว
 *  จะกลายเป็นการรับรองเนื้อหาที่คนเซ็นไม่เคยเห็น (เหตุผลเดียวกับที่ resubmittedFromId ห้ามแก้ใบ rejected) */
export async function updateAccessRequestSystems(input: {
  requestId: number;
  systemOptionIds: number[];
  systemVariants?: Record<number, string>;
  otherSystemText?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("access:update");
    if (input.systemOptionIds.length === 0) return { ok: false, error: "กรุณาเลือกระบบอย่างน้อย 1 รายการ" };

    const req = await prisma.accessRequest.findUnique({
      where: { id: input.requestId },
      select: { status: true, systems: { include: { option: true } } },
    });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    if (req.status !== "draft" && req.status !== "pending") return { ok: false, error: "แก้ไขรายการระบบได้เฉพาะคำขอที่ยังไม่อนุมัติครบทุกขั้น" };

    const systems = await prisma.accessSystemOption.findMany({
      where: { id: { in: input.systemOptionIds } },
      include: { variants: { where: { isActive: true } } },
    });
    if (systems.length !== input.systemOptionIds.length) return { ok: false, error: "มีรายการระบบที่เลือกไม่ถูกต้อง" };

    const variantBySystemId = new Map<number, string>();
    for (const s of systems) {
      if (s.variants.length === 0) continue;
      const chosenCode = input.systemVariants?.[s.id];
      const variant = s.variants.find((v) => v.code === chosenCode);
      if (!variant) return { ok: false, error: `กรุณาเลือกตัวเลือกย่อยของ "${s.nameTh}" ด้วย` };
      variantBySystemId.set(s.id, variant.label);
    }

    const before = req.systems.map((s) => s.option.nameTh).join(", ") || "-";
    const after = systems.map((s) => s.nameTh).join(", ");

    await prisma.$transaction([
      prisma.accessRequestSystem.deleteMany({ where: { requestId: input.requestId } }),
      prisma.accessRequestSystem.createMany({
        data: systems.map((s) => ({ requestId: input.requestId, systemOptionId: s.id, labelSnapshot: s.nameTh, variantLabel: variantBySystemId.get(s.id) ?? null })),
      }),
      prisma.accessRequest.update({ where: { id: input.requestId }, data: { otherSystemText: input.otherSystemText?.trim() || null } }),
    ]);
    await auditReq(input.requestId, "update", `แก้ไขรายการระบบที่ขอ: "${before}" → "${after}"`, op.email);
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ล็อกอินแล้วกดอนุมัติ/ไม่อนุมัติขั้นของตัวเอง — ทางเดียวที่ HR/IT (มีบัญชี) ใช้ ส่วนหัวหน้า/MD
 *  ที่ไม่มีบัญชีใช้ decideByToken() แทน (Phase 4) */
export async function decideAccessStep(input: {
  requestId: number;
  stepNo: number;
  approve: boolean;
  note?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await getOperator();
    if (!op.email || !op.isActive) return { ok: false, error: "คุณไม่มีสิทธิ์ทำรายการนี้" };
    // ไม่อนุมัติต้องมีเหตุผลเสมอ — guard ฝั่ง server (หน้าจอ/ลิงก์อนุมัติเฉพาะกิจก็บังคับกรอกเหมือนกัน)
    if (!input.approve && !input.note?.trim()) return { ok: false, error: "กรอกเหตุผลที่ไม่อนุมัติ" };

    const request = await prisma.accessRequest.findUnique({
      where: { id: input.requestId },
      select: { status: true, supervisorEmployeeId: true, departmentId: true, kind: true },
    });
    if (!request) return { ok: false, error: "ไม่พบคำขอ" };

    const stepsRaw = await prisma.accessRequestStep.findMany({
      where: { requestId: input.requestId },
      orderBy: { stepNo: "asc" },
    });
    const step = stepsRaw.find((s) => s.stepNo === input.stepNo);
    if (!step) return { ok: false, error: "ไม่พบขั้นอนุมัตินี้" };
    const priorStepsRaw = stepsRaw.filter((s) => s.stepNo < input.stepNo);

    // decideStep/priorSteps/actor ไม่ขึ้นต่อกันเลย — เดิมรอทีละตัว ยิงคู่ขนานแทน
    const [decideStep, priorSteps, actor] = await Promise.all([
      toDecideStep(step, request),
      Promise.all(priorStepsRaw.map((s) => toDecideStep(s, request))),
      buildAppActor(op),
    ]);

    const gate = canDecideStep({
      step: decideStep,
      priorSteps,
      requestStatus: request.status,
      approve: input.approve,
      actor,
    });
    if (!gate.ok) return { ok: false, error: gate.reason };

    const h = await headers();
    const ip = getClientIp(h);
    const ua = h.get("user-agent")?.slice(0, 255) ?? null;

    await applyStepDecision({
      requestId: input.requestId,
      requestStatus: request.status,
      requestKind: request.kind,
      step,
      allSteps: stepsRaw,
      approve: input.approve,
      actor: { via: "app", email: op.email, employeeId: actor.employeeId, name: op.name, title: op.jobTitle, ip, userAgent: ua },
      note: input.note,
    });

    await auditReq(input.requestId, "update", `${input.approve ? "อนุมัติ" : "ไม่อนุมัติ"}ขั้นที่ ${input.stepNo} (${step.label})${input.approve ? "" : ` · เหตุผล: ${input.note!.trim().slice(0, 200)}`}`, op.email);
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function cancelAccessRequest(id: number, reason?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("access:update");
    const req = await prisma.accessRequest.findUnique({ where: { id }, select: { status: true } });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    if (["completed", "cancelled"].includes(req.status)) return { ok: false, error: "คำขอนี้ปิดแล้ว" };
    await prisma.accessRequest.update({ where: { id }, data: { status: "cancelled", outcomeReason: reason?.trim() || null } });
    await auditReq(id, "update", `ยกเลิกคำขอ${reason?.trim() ? `: ${reason.trim().slice(0, 120)}` : ""}`, op.email);
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function softDeleteAccessRequest(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("access:delete");
    await prisma.accessRequest.update({ where: { id }, data: { deletedAt: new Date() } });
    await auditReq(id, "delete", "ลบคำขอ (ย้ายไปถังขยะ)", op.email);
    revalidate();
    revalidatePath("/settings/trash");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** พนักงานกด "รับทราบ" จากหน้าติดตามสาธารณะ (ไม่ต้องล็อกอิน — ต้องมี trackToken ที่เดาไม่ได้) */
export async function acknowledgeAccessRequest(trackToken: string): Promise<ActionResult> {
  try {
    const req = await prisma.accessRequest.findUnique({ where: { trackToken }, select: { id: true, outcomeApproved: true, acknowledgedAt: true } });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    if (req.outcomeApproved == null) return { ok: false, error: "ยังไม่มีผลการดำเนินการให้รับทราบ" };
    if (req.acknowledgedAt) return { ok: true };
    await prisma.accessRequest.update({ where: { id: req.id }, data: { acknowledgedAt: new Date() } });
    await logAudit({ entity: "access_request", entityId: req.id, action: "update", summary: "พนักงานกดรับทราบผลการดำเนินการ" });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * "ระบบที่มีสิทธิ์อยู่ตอนนี้จริง" ของพนักงานคนนี้ — จากใบ**ล่าสุดสุดที่เสร็จสมบูรณ์**ใน (ขอสิทธิ์ ∪
 * แก้ไขสิทธิ์) เพราะใบแก้ไขสิทธิ์ (modify) แทนที่รายการเดิมทั้งชุดเสมอ ไม่ใช่บวกเพิ่ม (ดู CONTEXT.md
 * "Current granted systems") ใช้ติ๊กช่วยตอนสร้างใบยกเลิก/ใบแก้ไขสิทธิ์แบบเลือกพนักงานตรง ๆ (ไม่ได้กด
 * จากปุ่มในใบขอเดิม) กันไม่ให้ IT ต้องนั่งนึกเองว่าคนนี้มีสิทธิ์อะไรอยู่บ้าง
 */
export async function getEmployeeCurrentSystems(employeeId: number): Promise<ActionResult & { systemIds: number[] }> {
  try {
    await requireCap("access:update");
    const latest = await prisma.accessRequest.findFirst({
      where: { employeeId, kind: { in: ["grant", "modify"] }, status: "completed", deletedAt: null },
      orderBy: { completedAt: "desc" },
      include: { systems: { select: { systemOptionId: true } } },
    });
    return { ok: true, systemIds: latest?.systems.map((s) => s.systemOptionId) ?? [] };
  } catch (e) {
    return { ok: false, error: (e as Error).message, systemIds: [] };
  }
}

/**
 * สร้างใบยกเลิกสิทธิ์ (FM-IT-10) จากใบขอสิทธิ์เดิม — ดึงระบบที่เคยเปิดไว้มาติ๊กให้อัตโนมัติ ผูก
 * revokesRequestId กลับไปหาใบเดิม ทำให้ระบบตอบได้เองว่า "คนนี้เคยเปิดสิทธิ์อะไรไว้บ้าง" ซึ่งเป็น
 * ช่องโหว่ที่กระดาษปิดไม่ได้เลย (ไม่มีอะไรเชื่อมใบขอกับใบยกเลิกของคนคนเดียวกัน)
 */
export async function createRevokeFromGrant(grantId: number): Promise<ActionResult & { id?: number; requestNo?: string }> {
  try {
    const op = await requireCap("access:create");
    const grant = await prisma.accessRequest.findUnique({
      where: { id: grantId },
      include: { systems: true },
    });
    if (!grant) return { ok: false, error: "ไม่พบคำขอ" };
    if (grant.kind !== "grant") return { ok: false, error: "ใช้ได้เฉพาะใบขอสิทธิ์เท่านั้น" };
    if (grant.systems.length === 0) return { ok: false, error: "ใบขอสิทธิ์นี้ไม่มีระบบที่เปิดไว้ให้ยกเลิก" };

    const existing = await prisma.accessRequest.findFirst({
      where: { revokesRequestId: grantId, deletedAt: null },
      select: { id: true, requestNo: true },
    });
    if (existing) return { ok: true, id: existing.id, requestNo: existing.requestNo };

    const result = await createAccessRequestCore(
      {
        kind: "revoke",
        employeeId: grant.employeeId,
        titlePrefix: grant.titlePrefix,
        firstName: grant.firstName,
        lastName: grant.lastName,
        employeeCode: grant.employeeCode,
        jobTitle: grant.jobTitle,
        departmentId: grant.departmentId,
        systemOptionIds: grant.systems.map((s) => s.systemOptionId),
      },
      { source: "internal", createdByEmail: op.email, ipAddress: null },
    );
    if (result.ok && result.id) {
      await prisma.accessRequest.update({ where: { id: result.id }, data: { revokesRequestId: grantId } });
      await auditReq(result.id, "create", `สร้างใบยกเลิกสิทธิ์จากใบขอสิทธิ์ ${grant.requestNo}`, op.email);
    }
    return result;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ติ๊ก/ยกเลิกติ๊กเช็คลิสต์งาน IT ต่อคำขอ — งานที่มี writesBackTo ต้องกรอกค่าที่ได้จริงมาด้วย
 * (เช่น "สร้างอีเมล M365" ต้องมีอีเมลที่สร้างจริง) แล้วเขียนกลับทะเบียนพนักงานในทรานแซกชันเดียวกัน
 * ไม่งั้นข้อมูลจะแตกเป็นสองที่ทันทีที่ใช้งานจริง — คำขอต้องผูกกับพนักงานแล้วก่อนติ๊กงานที่เขียนกลับได้
 */
export async function toggleProvisionTask(input: {
  taskId: number;
  done: boolean;
  writeBackValue?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("access:provision");
    const task = await prisma.accessProvisionTask.findUnique({
      where: { id: input.taskId },
      include: { request: { select: { id: true, requestNo: true, employeeId: true } } },
    });
    if (!task) return { ok: false, error: "ไม่พบรายการ" };

    await prisma.$transaction(async (tx) => {
      if (input.done && task.writesBackTo) {
        if (!task.request.employeeId) throw new Error("ยังไม่ได้ผูกคำขอนี้กับพนักงานในทะเบียน — ผูกก่อนแล้วค่อยติ๊กรายการนี้");
        if (!input.writeBackValue?.trim()) throw new Error("กรุณากรอกค่าที่ต้องบันทึกกลับทะเบียนพนักงาน");
        const field = task.writesBackTo.split(".")[1];
        if (field === "email") await tx.employee.update({ where: { id: task.request.employeeId }, data: { email: input.writeBackValue.trim() } });
        else if (field === "m365Plan") await tx.employee.update({ where: { id: task.request.employeeId }, data: { m365Plan: input.writeBackValue.trim() } });
      }
      await tx.accessProvisionTask.update({
        where: { id: input.taskId },
        data: { doneAt: input.done ? new Date() : null, doneByEmail: input.done ? op.email : null },
      });
    });

    await auditReq(task.request.id, "update", `${input.done ? "ทำ" : "ยกเลิก"}เช็คลิสต์: ${task.label}`, op.email);
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ปิดใบ = ยืนยันว่า IT ดำเนินการครบแล้ว — ต้องทำเช็คลิสต์ครบทุกข้อก่อน ไม่งั้นจะปิดใบทั้งที่ยังเปิดสิทธิ์ไม่ครบ
 *
 * 2569-08-23: เลิกเก็บ username/รหัสผ่านที่ออกให้แล้ว (ตกลงกับผู้ใช้) — IT สร้างบัญชีใน Microsoft 365
 * เองซึ่งสุ่มรหัสผ่านให้อยู่แล้ว แล้วส่งรหัสให้เจ้าตัวทางช่องทางส่วนตัว ระบบไม่ควรเป็นที่เก็บรหัสผ่าน
 * ของคนอื่นโดยไม่จำเป็น (ลดทั้งความเสี่ยงและต้นทุนการหมุน ENCRYPTION_KEY ในอนาคต)
 */
export async function issueOutcomeNotice(input: {
  requestId: number;
  noticeToName?: string | null;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("access:provision");
    const req = await prisma.accessRequest.findUnique({
      where: { id: input.requestId },
      select: { status: true, requestNo: true, kind: true, employeeId: true, _count: { select: { tasks: true } } },
    });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    if (req.status !== "provisioning" && req.status !== "approved") return { ok: false, error: "ปิดใบได้เฉพาะคำขอที่อนุมัติแล้วเท่านั้น" };
    const pendingTasks = await prisma.accessProvisionTask.count({ where: { requestId: input.requestId, doneAt: null } });
    if (pendingTasks > 0) return { ok: false, error: `ยังทำเช็คลิสต์ไม่ครบ (ค้าง ${pendingTasks} รายการ)` };

    await prisma.$transaction(async (tx) => {
      // อัปเดตแบบมีเงื่อนไขสถานะ (atomic) — เช็คสถานะข้างบนอยู่นอกทรานแซกชัน กดส่งซ้ำ/สองหน้าต่างพร้อมกัน
      // เคยผ่านทั้งคู่ แล้วคืนอุปกรณ์ + ลบพนักงานซ้ำสองรอบ (movement "return" ซ้อน)
      const claimed = await tx.accessRequest.updateMany({
        where: { id: input.requestId, status: { in: ["provisioning", "approved"] } },
        data: {
          status: "completed",
          outcomeApproved: true,
          noticeToName: input.noticeToName?.trim() || null,
          noticeIssuedAt: new Date(),
          noticeIssuedByEmail: op.email,
          completedAt: new Date(),
        },
      });
      if (claimed.count === 0) throw new Error("คำขอนี้ถูกปิดไปแล้ว");
      // ใบยกเลิกสิทธิ์ (FM-IT-10) ปิดสมบูรณ์แล้ว = พนักงานออกจริง — คืนอุปกรณ์ทุกชิ้นอัตโนมัติ +
      // ปิดการใช้งาน (ตกลงกับผู้ใช้แล้ว) ใช้ utility เดียวกับที่ลบพนักงานจากหน้าตั้งค่าใช้อยู่แล้ว
      // ไม่ทำกับใบขอสิทธิ์ (grant) เพราะปิดใบแปลว่า "เปิดสิทธิ์ให้ครบแล้ว" ไม่ใช่คนออก
      if (req.kind === "revoke" && req.employeeId) {
        await unassignAndSoftDeleteEmployee(tx, req.employeeId, op.email);
      }
    }, { timeout: 60_000, maxWait: 15_000 }); // คืนอุปกรณ์ต่อชิ้นอาจหลายสิบแถว

    if (req.kind === "revoke" && req.employeeId) {
      // ทะเบียนอุปกรณ์ครอบ unstable_cache — ชิ้นที่เพิ่งคืนเข้าคลังต้องไม่ค้างชื่อผู้ถือเดิม
      revalidatePath("/assets", "layout");
      updateTag(PAGE_CACHE_TAGS.assets);
    }
    await auditReq(input.requestId, "update", `แจ้งผลและปิดใบ${req.kind === "revoke" && req.employeeId ? " — ปิดการใช้งานพนักงาน + คืนอุปกรณ์อัตโนมัติ" : ""}`, op.email);
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เปิดดูเลขบัตรประชาชนเต็ม — ต้องมีสิทธิ์เฉพาะและมี audit log ทุกครั้ง */
export async function revealAccessNationalId(requestId: number): Promise<{ ok: boolean; value?: string | null; error?: string }> {
  try {
    const op = await requireCap("access:password:reveal");
    const req = await prisma.accessRequest.findUnique({ where: { id: requestId }, select: { nationalIdEnc: true } });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    await logAudit({ entity: "access_request", entityId: requestId, action: "view", summary: "เปิดดูเลขบัตรประชาชนเต็ม", byEmail: op.email });
    return { ok: true, value: decrypt(req.nationalIdEnc) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * เปิดดูเลขบัตรประชาชนที่บันทึกไว้ล่าสุดของพนักงานคนนี้ (Employee.nationalIdEnc) — ใช้เติมช่องอัตโนมัติ
 * ตอนสร้างคำขอแก้ไข/ยกเลิกสิทธิ์ให้คนที่เคยกรอกไว้แล้ว กันไม่ต้องพิมพ์ซ้ำ (ตกลงกับผู้ใช้ 2569-08-23)
 * ใช้สิทธิ์เดียวกับ revealAccessNationalId เพราะเป็นการเปิดดู PII เต็มเหมือนกัน + มี audit log ทุกครั้ง
 */
export async function revealEmployeeNationalId(employeeId: number): Promise<{ ok: boolean; value?: string | null; error?: string }> {
  try {
    const op = await requireCap("access:password:reveal");
    const emp = await prisma.employee.findUnique({ where: { id: employeeId }, select: { nationalIdEnc: true, fullName: true } });
    if (!emp) return { ok: false, error: "ไม่พบพนักงาน" };
    if (!emp.nationalIdEnc) return { ok: true, value: null };
    await logAudit({ entity: "employee", entityId: employeeId, entityRef: emp.fullName, action: "view", summary: "เปิดดูเลขบัตรประชาชนเต็ม (เติมในแบบฟอร์มคำขอสิทธิ์)", byEmail: op.email });
    return { ok: true, value: decrypt(emp.nationalIdEnc) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * เช็คแบบเบามาก (PK lookup + step แถวเดียวหลักหน่วย) ว่าใบนี้ขยับไปหรือยัง — สำหรับหน้ารายละเอียดที่เปิดค้าง
 * ไว้ให้ poll เป็นระยะ (ดู access-request-detail-view.tsx) เพื่อรู้ว่ามีคนอนุมัติผ่านช่องทางอื่น (เช่นกดผ่าน
 * ปุ่ม LINE จากอีกเครื่อง) ไปแล้วโดยไม่ต้องรีเฟรชเอง — ห้ามใส่ query หนักลงมาที่นี่ (ดู
 * getAlertPulse/getAlerts ที่ src/lib/actions/alerts.ts เป็นแบบอย่าง: ตัวที่ poll ได้ต้องถูกที่สุดในไฟล์เสมอ)
 */
export async function getAccessRequestPulse(id: number): Promise<{ status: string; stepsFingerprint: string } | null> {
  await requireAuth();
  const req = await prisma.accessRequest.findUnique({
    where: { id },
    select: { status: true, steps: { select: { stepNo: true, decision: true }, orderBy: { stepNo: "asc" } } },
  });
  if (!req) return null;
  return { status: req.status, stepsFingerprint: req.steps.map((s) => `${s.stepNo}:${s.decision}`).join(",") };
}

/**
 * ย้ายคำขอสิทธิ์ที่ยื่นผิดช่อง (เช่น "ติดตั้ง driver printer", ลืมรหัสผ่าน) ไปเป็นคำร้อง IT support
 * mockup: docs/mockups/access-move-to-it-nx-minimal.html (ผู้ใช้อนุมัติ 2569-10-26)
 * - เฉพาะใบ pending ที่ยังไม่มีขั้นไหนตัดสิน — อนุมัติไปแล้วอย่างน้อย 1 ขั้น = เป็นคำขอสิทธิ์จริง
 * - คำร้องใหม่ createdAt = ตอนกดย้าย → นาฬิกา SLA/KPI M2 เริ่มนับตอนนี้ (ผู้ใช้เลือก "ก" 2569-10-26)
 * - ใบเดิม: status cancelled + movedToRequestId · ลิงก์อนุมัติที่ส่ง LINE ไปแล้วถูกเพิกถอน
 *   (ลิงก์ของใบที่ไม่ใช่ pending ถูกปฏิเสธอยู่แล้วใน access-approval-public.ts — revokedAt ทำให้ข้อมูลชัด)
 * - ไม่ยิง Discord/popup ของคำร้องใหม่ — คนกดย้ายคือเจ้าหน้าที่ IT เอง
 */
export async function moveAccessRequestToItRequest(input: {
  id: number; description: string; impact: "low" | "medium" | "high"; location?: string | null;
}): Promise<ActionResult & { requestId?: number; requestNo?: string }> {
  try {
    const op = await requireCap("access:update");
    const description = input.description.trim();
    if (!description) return { ok: false, error: "กรุณากรอกรายละเอียดปัญหา" };
    if (!["low", "medium", "high"].includes(input.impact)) return { ok: false, error: "กรุณาเลือกผลกระทบ" };
    const stream = await getRequestStreamByCode("it_support");
    if (!stream) return { ok: false, error: "ไม่พบช่องรับงาน IT support" };
    const autoAssignee = stream.defaultAssigneeEmail?.trim()
      ? await prisma.appUser.findFirst({ where: { email: stream.defaultAssigneeEmail.trim(), isActive: true }, select: { email: true } })
      : null;

    const prefix = dailyRequestPrefix(stream.prefix);
    let created: { id: number; requestNo: string; accessNo: string } | null = null;
    for (let attempt = 0; attempt < 6 && !created; attempt++) {
      const requestNo = `${prefix}${String(await nextRequestSeq(prefix)).padStart(4, "0")}`;
      try {
        created = await prisma.$transaction(async (tx) => {
          const req = await tx.accessRequest.findUnique({
            where: { id: input.id },
            select: {
              requestNo: true, status: true, deletedAt: true, movedToRequestId: true,
              titlePrefix: true, firstName: true, lastName: true, departmentId: true,
              steps: { select: { decision: true } },
            },
          });
          if (!req || req.deletedAt) throw new Error("ไม่พบคำขอ");
          if (req.movedToRequestId) throw new Error("คำขอนี้ย้ายไปเป็นคำร้อง IT แล้ว");
          if (req.status !== "pending") throw new Error("ย้ายได้เฉพาะคำขอที่รออนุมัติ");
          if (req.steps.some((s) => s.decision !== "pending")) throw new Error("มีขั้นที่ตัดสินไปแล้ว ย้ายไม่ได้ — ใช้ยกเลิกคำขอแทน");

          const rr = await tx.repairRequest.create({
            data: {
              requestNo, trackToken: generateTrackToken(),
              // ฟอร์มแจ้งซ่อมเก็บชื่อ-นามสกุลรวมในช่องเดียว (reporterName) — ทำแบบเดียวกัน
              reporterName: [req.titlePrefix, req.firstName, req.lastName].filter(Boolean).join(" ").trim().slice(0, 100),
              problemTypes: [], description, location: (input.location ?? "").trim(),
              impact: input.impact, priority: computePriority(input.impact, null),
              extraData: { movedFromAccess: { label: "ย้ายมาจากคำขอสิทธิ์", value: req.requestNo } } as Prisma.InputJsonValue,
              attachments: [],
              stream: { connect: { id: stream.id } },
              ...(autoAssignee ? { assignedToEmail: autoAssignee.email } : {}),
              ...(req.departmentId ? { department: { connect: { id: req.departmentId } } } : {}),
            },
            select: { id: true, requestNo: true },
          });
          const now = new Date();
          await tx.accessRequest.update({
            where: { id: input.id },
            data: {
              status: "cancelled", outcomeReason: `ย้ายไปเป็นคำร้อง IT ${rr.requestNo}`,
              movedToRequestId: rr.id, movedAt: now, movedByEmail: op.email ?? null,
            },
          });
          await tx.accessApprovalToken.updateMany({ where: { requestId: input.id, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
          return { id: rr.id, requestNo: rr.requestNo, accessNo: req.requestNo };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (e) {
        // P2002 = เลขที่ใบ/รหัสติดตามชน → ออกเลขใหม่ · P2034 = มีคนแก้ใบนี้พร้อมกัน → ลองใหม่
        if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2002" || e.code === "P2034")) continue;
        throw e;
      }
    }
    if (!created) return { ok: false, error: "ออกเลขคำร้องไม่สำเร็จ กรุณาลองใหม่" };

    await auditReq(input.id, "update", `ย้ายไปเป็นคำร้อง IT ${created.requestNo}`, op.email);
    await logAudit({ entity: "repair_request", entityId: created.id, entityRef: created.requestNo, action: "create", summary: `สร้างจากคำขอสิทธิ์ ${created.accessNo} (ยื่นผิดช่อง)`, byEmail: op.email });
    revalidate();
    revalidatePath("/repairs/requests");
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    scheduleRefresh("repair-requests");
    return { ok: true, requestId: created.id, requestNo: created.requestNo };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
