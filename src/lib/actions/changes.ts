"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { logAudit } from "./audit";
import { writeAppSettings } from "@/lib/app-settings-write";
import { todayISOInThailand } from "@/lib/utils";
import {
  CHANGE_RESULTS, CHANGE_TYPES, activeStep, canCancelChange, canDecideChange, canEditChange, changeRisk, isLevel, nextChangeNo, requestNoFromLabel,
  type ChangeResult, type ChangeStatus, type ChangeType, type Decision,
} from "@/lib/changes";
import { CHANGE_APPROVER_KEYS, applyChangeDecision, buildApprovalRows, isSameEmail, sendLineForActiveChangeStep } from "@/lib/changes-server";

/**
 * การเปลี่ยนแปลงระบบ (หน้า /changes) — ทุก action ตรวจสิทธิ์ change:* (ตั้งค่าสายอนุมัติ = ผู้ดูแลระบบ) และบันทึก audit (entity "system_change")
 * การอนุมัติไม่ใช่สิทธิ์ของบทบาท: ผูกกับผู้อนุมัติของขั้นนั้น (ขั้นที่ยังไม่ตั้งผู้อนุมัติ ผู้ดูแลระบบตัดสินแทนได้) · ผู้ลงมืออนุมัติใบตัวเองไม่ได้
 */
type Result = { ok: boolean; error?: string; fieldErrors?: Record<string, string>; changeNo?: string };

const t = (v: string | null | undefined) => (v ?? "").trim();
const beYear = () => Number(todayISOInThailand().slice(0, 4)) + 543;
const when = (v: string | null | undefined) => { if (!v) return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d : null; };
const mins = (v: unknown, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : null);

function revalidate(changeNo?: string) {
  revalidatePath("/changes");
  if (changeNo) revalidatePath(`/changes/${changeNo}`);
  revalidatePath("/calendar");
}

export type SaveChangeInput = {
  id?: number; title: string; systemId: number; changeType: ChangeType; impact: number; likelihood: number;
  reason: string; plan: string; testPlan: string; rollbackPlan: string; rollbackMinutes: number;
  /** ISO */
  plannedStart: string; plannedMinutes: number; downtimeMinutes: number; userNotice?: string | null;
  implementerEmail: string; sourceRequestNo?: string | null;
  /** true = ส่งเข้าสายอนุมัติ (มาตรฐาน → รอลงมือทันที · ฉุกเฉิน → กำลังลงมือ รออนุมัติย้อนหลัง) · false = บันทึกร่าง */
  submit: boolean;
};

/** สร้าง/แก้ใบ — แก้ได้เฉพาะร่างกับใบที่รออนุมัติ (ใบรออนุมัติที่แก้แล้ว สายอนุมัติเริ่มใหม่ตั้งแต่ขั้นแรก) */
export async function saveChange(input: SaveChangeInput): Promise<Result> {
  const op = await requireCap(input.id ? "change:update" : "change:create");
  const e: Record<string, string> = {};
  const title = t(input.title);
  if (!title) e.title = "กรอกเรื่องก่อน เช่น เพิ่มช่องบันทึกค่าออกซิเจนในหน้าจอพยาบาล";
  if (!CHANGE_TYPES.includes(input.changeType)) e.changeType = "เลือกประเภท";
  if (!isLevel(input.impact)) e.impact = "เลือกผลกระทบถ้าพลาด";
  if (!isLevel(input.likelihood)) e.likelihood = "เลือกโอกาสพลาด";
  const plannedStart = when(input.plannedStart);
  if (!plannedStart) e.plannedStart = "ระบุวันเวลาที่จะเริ่มลงมือ";
  const plannedMinutes = mins(input.plannedMinutes, 7 * 24 * 60);
  if (!plannedMinutes) e.plannedMinutes = "ระบุเวลาที่ใช้เป็นนาที มากกว่า 0";
  const downtimeMinutes = mins(input.downtimeMinutes, 7 * 24 * 60);
  if (downtimeMinutes == null) e.downtimeMinutes = "ระบุนาทีที่ระบบหยุด (0 = ไม่หยุด)";
  const rollbackMinutes = mins(input.rollbackMinutes, 7 * 24 * 60);
  if (rollbackMinutes == null) e.rollbackMinutes = "ระบุนาทีที่ใช้ย้อนกลับ";
  // ร่างเก็บได้แม้แผนยังไม่ครบ · ส่งขออนุมัติต้องครบทุกช่องที่ผู้อนุมัติต้องอ่าน
  if (input.submit) {
    if (!t(input.reason)) e.reason = "บอกเหตุผลที่ต้องเปลี่ยน";
    if (!t(input.plan)) e.plan = "ใส่ขั้นตอนที่จะทำ";
    if (!t(input.testPlan)) e.testPlan = "บอกว่าจะทดสอบหลังลงอย่างไร";
    if (!t(input.rollbackPlan)) e.rollbackPlan = "ใส่แผนย้อนกลับก่อนส่ง — ทุกใบต้องมีทางคืนสภาพเดิม";
  }
  const [system, implementer, sourceRequest] = await Promise.all([
    prisma.changeSystem.findUnique({ where: { id: input.systemId }, select: { id: true, name: true, isActive: true, ownerEmployeeId: true } }),
    prisma.appUser.findUnique({ where: { email: t(input.implementerEmail) }, select: { email: true, fullName: true, isActive: true } }),
    requestNoFromLabel(input.sourceRequestNo) ? prisma.repairRequest.findFirst({ where: { requestNo: requestNoFromLabel(input.sourceRequestNo) }, select: { id: true } }) : null,
  ]);
  if (!system || !system.isActive) e.systemId = "เลือกระบบ";
  if (!implementer || !implementer.isActive) e.implementerEmail = "เลือกผู้ลงมือจากบัญชีผู้ใช้ที่ยังใช้งานอยู่";
  if (requestNoFromLabel(input.sourceRequestNo) && !sourceRequest) e.sourceRequestNo = `ไม่พบคำร้องเลขที่ ${requestNoFromLabel(input.sourceRequestNo)}`;
  if (Object.keys(e).length) return { ok: false, error: "ยังกรอกไม่ครบ", fieldErrors: e };

  const impact = input.impact as 1 | 2 | 3, likelihood = input.likelihood as 1 | 2 | 3;
  const riskLevel = changeRisk(impact, likelihood);
  const data = {
    title: title.slice(0, 200), systemId: system!.id, changeType: input.changeType, impact, likelihood, riskLevel,
    reason: t(input.reason), plan: t(input.plan), testPlan: t(input.testPlan), rollbackPlan: t(input.rollbackPlan), rollbackMinutes: rollbackMinutes!,
    plannedStart: plannedStart!, plannedMinutes: plannedMinutes!, downtimeMinutes: downtimeMinutes!, userNotice: t(input.userNotice) || null,
    implementerEmail: implementer!.email, implementerName: (implementer!.fullName ?? implementer!.email).slice(0, 120),
    sourceRequestId: sourceRequest?.id ?? null,
  };
  const submitted = input.submit
    ? {
      status: (input.changeType === "standard" ? "approved" : input.changeType === "emergency" ? "in_progress" : "pending") as ChangeStatus,
      submittedAt: new Date(),
      // งานฉุกเฉินลงมือไปแล้ว/กำลังลงมือ — ใช้เวลาเริ่มที่กรอกเป็นเวลาเริ่มจริง (แก้ได้ตอนบันทึกผล)
      ...(input.changeType === "emergency" ? { startedAt: plannedStart! } : {}),
    }
    : { status: "draft" as ChangeStatus, submittedAt: null };
  const steps = input.submit ? await buildApprovalRows({ type: input.changeType, risk: riskLevel, system: { name: system!.name, ownerEmployeeId: system!.ownerEmployeeId } }) : [];

  try {
    let changeNo: string;
    let id: number;
    if (input.id) {
      const cur = await prisma.systemChange.findUnique({ where: { id: input.id }, select: { status: true, changeNo: true } });
      if (!cur) return { ok: false, error: "ไม่พบใบนี้" };
      if (!canEditChange(cur.status as ChangeStatus)) return { ok: false, error: "ใบนี้ผ่านสายอนุมัติไปแล้ว แก้ไม่ได้ ถ้าต้องเปลี่ยนแผนให้ยกเลิกแล้วขอใหม่" };
      await prisma.$transaction(async (tx) => {
        await tx.systemChangeApproval.deleteMany({ where: { changeId: input.id } });
        await tx.systemChange.update({ where: { id: input.id }, data: { ...data, ...submitted, approvals: { create: steps } } });
      });
      changeNo = cur.changeNo; id = input.id;
    } else {
      const year = beYear();
      let created: { id: number; changeNo: string } | null = null;
      // เลขที่ใบชนกันได้เมื่อสองคนกดพร้อมกัน — ลองใหม่ไม่เกิน 3 ครั้ง
      for (let i = 0; i < 3 && !created; i++) {
        const existing = await prisma.systemChange.findMany({ where: { changeNo: { startsWith: `CHG-${year}-` } }, select: { changeNo: true } });
        try {
          created = await prisma.systemChange.create({
            data: { ...data, ...submitted, changeNo: nextChangeNo(existing.map((x) => x.changeNo), year), createdByEmail: op.email, approvals: { create: steps } },
            select: { id: true, changeNo: true },
          });
        } catch (err) {
          if ((err as { code?: string }).code !== "P2002") throw err;
        }
      }
      if (!created) return { ok: false, error: "ออกเลขที่ใบไม่สำเร็จ ลองกดอีกครั้ง" };
      changeNo = created.changeNo; id = created.id;
    }
    await logAudit({
      entity: "system_change", entityId: id, entityRef: changeNo, action: input.id ? "update" : "create", byEmail: op.email,
      summary: `${input.id ? "แก้" : "สร้าง"}ใบขอเปลี่ยนแปลง ${changeNo}: ${title}${input.submit ? " · ส่งขออนุมัติ" : " · ร่าง"}`,
    });
    if (input.submit && steps.length) after(() => sendLineForActiveChangeStep(id));
    revalidate(changeNo);
    return { ok: true, changeNo };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "บันทึกไม่สำเร็จ" };
  }
}

/** ตัดสินขั้นที่ถึงคิวในระบบ — ต้องเป็นผู้อนุมัติของขั้นนั้น (ขั้นที่ยังไม่ตั้งผู้อนุมัติ = ผู้ดูแลระบบ) และไม่ใช่ผู้ลงมือ */
export async function decideChangeStep(input: { changeId: number; approve: boolean; note?: string | null }): Promise<Result> {
  const op = await requireCap("change:view");
  const note = t(input.note) || null;
  if (!input.approve && !note) return { ok: false, error: "กรอกเหตุผลที่ไม่อนุมัติ", fieldErrors: { note: "กรอกเหตุผลที่ไม่อนุมัติ ผู้ขอต้องรู้ว่าต้องแก้อะไร" } };
  const c = await prisma.systemChange.findUnique({
    where: { id: input.changeId },
    select: { id: true, changeNo: true, status: true, implementerEmail: true, approvals: { select: { id: true, stepNo: true, decision: true, retroactive: true, approverEmployeeId: true, label: true } } },
  });
  if (!c) return { ok: false, error: "ไม่พบใบนี้" };
  const step = activeStep(c.approvals.map((a) => ({ ...a, decision: a.decision as Decision })));
  if (!step) return { ok: false, error: "ใบนี้ไม่มีขั้นที่รออนุมัติ" };
  if (!step.retroactive && c.status !== "pending") return { ok: false, error: "ใบนี้ไม่ได้อยู่ระหว่างรออนุมัติ" };
  const isImplementer = isSameEmail(op.email, c.implementerEmail);
  if (isImplementer) return { ok: false, error: "ผู้ลงมืออนุมัติใบของตัวเองไม่ได้" };
  const [me, approver] = await Promise.all([
    op.email ? prisma.appUser.findUnique({ where: { email: op.email }, select: { employeeId: true } }) : null,
    step.approverEmployeeId != null ? prisma.employee.findUnique({ where: { id: step.approverEmployeeId }, select: { appUser: { select: { email: true } } } }) : null,
  ]);
  const approverIsImplementer = isSameEmail(approver?.appUser?.email, c.implementerEmail);
  const allowed = canDecideChange({ approverEmployeeId: step.approverEmployeeId, approverIsImplementer }, { employeeId: me?.employeeId ?? null, isAdmin: op.isSystemAdmin, isImplementer });
  if (!allowed) {
    return { ok: false, error: step.approverEmployeeId == null ? "ขั้นนี้ยังไม่ได้ตั้งผู้อนุมัติ ผู้ดูแลระบบตัดสินแทนได้"
      : approverIsImplementer ? "ผู้อนุมัติของขั้นนี้คือผู้ลงมือเอง ผู้ดูแลระบบตัดสินแทนได้" : `ขั้นนี้เป็นของ${step.label} คนที่ตั้งไว้เท่านั้น` };
  }

  const r = await applyChangeDecision({ changeId: c.id, stepId: step.id, approve: input.approve, note, actor: { name: op.name ?? op.email, email: op.email, via: "app" } });
  if (!r.ok) return { ok: false, error: r.error };
  await logAudit({
    entity: "system_change", entityId: c.id, entityRef: c.changeNo, action: "update", byEmail: op.email,
    summary: `${input.approve ? "อนุมัติ" : "ไม่อนุมัติ"}ขั้น ${step.stepNo} (${step.label})${approverIsImplementer ? " แทนผู้ลงมือ" : ""}${note ? ` · ${note}` : ""}`,
  });
  if (r.nextPending) after(() => sendLineForActiveChangeStep(c.id));
  revalidate(c.changeNo);
  return { ok: true };
}

/** ส่งการ์ด LINE ของขั้นที่รออยู่ซ้ำ (เช่นผู้อนุมัติเพิ่งผูก LINE) — ออกโทเคนใหม่ ของเดิมใช้ไม่ได้ */
export async function resendChangeApproval(changeId: number): Promise<Result> {
  const op = await requireCap("change:update");
  const c = await prisma.systemChange.findUnique({ where: { id: changeId }, select: { changeNo: true, approvals: { select: { decision: true, approver: { select: { lineUserId: true, appUser: { select: { lineUserId: true } } } } }, orderBy: { stepNo: "asc" } } } });
  if (!c) return { ok: false, error: "ไม่พบใบนี้" };
  const step = c.approvals.find((a) => a.decision === "pending");
  if (!step) return { ok: false, error: "ไม่มีขั้นที่รออนุมัติ" };
  if (!(step.approver?.lineUserId ?? step.approver?.appUser?.lineUserId)) return { ok: false, error: "ผู้อนุมัติขั้นนี้ยังไม่ได้ผูก LINE" };
  await sendLineForActiveChangeStep(changeId);
  await logAudit({ entity: "system_change", entityId: changeId, entityRef: c.changeNo, action: "update", byEmail: op.email, summary: "ส่ง LINE ขออนุมัติซ้ำ" });
  return { ok: true };
}

/** เริ่มลงมือ — ใช้ได้เมื่อผ่านสายอนุมัติครบแล้ว (มาตรฐานรอลงมือได้ทันที) */
export async function beginChange(changeId: number): Promise<Result> {
  const op = await requireCap("change:update");
  const c = await prisma.systemChange.findUnique({ where: { id: changeId }, select: { changeNo: true, status: true } });
  if (!c) return { ok: false, error: "ไม่พบใบนี้" };
  if (c.status !== "approved") return { ok: false, error: c.status === "pending" ? "ใบนี้ยังรออนุมัติ เริ่มลงมือไม่ได้" : "ใบนี้เริ่มลงมือไม่ได้ในสถานะปัจจุบัน" };
  const n = await prisma.systemChange.updateMany({ where: { id: changeId, status: "approved" }, data: { status: "in_progress", startedAt: new Date() } });
  if (n.count !== 1) return { ok: false, error: "สถานะใบเปลี่ยนไปแล้ว ลองโหลดหน้าใหม่" };
  await logAudit({ entity: "system_change", entityId: changeId, entityRef: c.changeNo, action: "update", byEmail: op.email, summary: "เริ่มลงมือ" });
  revalidate(c.changeNo);
  return { ok: true };
}

/** บันทึกผล (หรือแก้ผลที่บันทึกแล้ว) — ผูกเหตุขัดข้อง/RCA ที่เกิดจากงานนี้ได้ในหน้าต่างเดียวกัน */
export async function recordChangeResult(input: {
  changeId: number; result: ChangeResult; startedAt: string; endedAt: string; actualDowntimeMinutes: number;
  note?: string | null; incidentId?: number | null; rcaCaseId?: number | null;
}): Promise<Result> {
  const op = await requireCap("change:update");
  const e: Record<string, string> = {};
  if (!CHANGE_RESULTS.includes(input.result)) e.result = "เลือกผล";
  const startedAt = when(input.startedAt), endedAt = when(input.endedAt);
  if (!startedAt) e.startedAt = "ระบุเวลาเริ่มจริง";
  if (!endedAt) e.endedAt = "ระบุเวลาเสร็จจริง";
  if (startedAt && endedAt && endedAt < startedAt) e.endedAt = "เวลาเสร็จต้องไม่ก่อนเวลาเริ่ม";
  const down = mins(input.actualDowntimeMinutes, 30 * 24 * 60);
  if (down == null) e.actualDowntimeMinutes = "ระบุนาทีที่ระบบหยุดจริง (0 = ไม่หยุด)";
  if (input.result === "rolled_back" && !t(input.note)) e.note = "บอกว่าเกิดอะไรขึ้นจึงต้องย้อนกลับ";
  if (Object.keys(e).length) return { ok: false, error: "ยังกรอกไม่ครบ", fieldErrors: e };
  const c = await prisma.systemChange.findUnique({ where: { id: input.changeId }, select: { changeNo: true, status: true } });
  if (!c) return { ok: false, error: "ไม่พบใบนี้" };
  if (c.status !== "in_progress" && c.status !== "done") return { ok: false, error: "บันทึกผลได้หลังเริ่มลงมือแล้วเท่านั้น" };
  await prisma.systemChange.update({
    where: { id: input.changeId },
    data: { status: "done", result: input.result, startedAt, endedAt, actualDowntimeMinutes: down, resultNote: t(input.note) || null, incidentId: input.incidentId ?? null, rcaCaseId: input.rcaCaseId ?? null },
  });
  await logAudit({ entity: "system_change", entityId: input.changeId, entityRef: c.changeNo, action: "update", byEmail: op.email, summary: `${c.status === "done" ? "แก้ผล" : "บันทึกผล"}: ${input.result}` });
  revalidate(c.changeNo);
  return { ok: true };
}

export async function cancelChange(changeId: number, reason: string): Promise<Result> {
  const op = await requireCap("change:update");
  if (!t(reason)) return { ok: false, error: "กรอกเหตุผลที่ยกเลิก", fieldErrors: { reason: "กรอกเหตุผลที่ยกเลิก" } };
  const c = await prisma.systemChange.findUnique({ where: { id: changeId }, select: { changeNo: true, status: true } });
  if (!c) return { ok: false, error: "ไม่พบใบนี้" };
  if (!canCancelChange(c.status as ChangeStatus)) return { ok: false, error: "ใบนี้ลงมือไปแล้ว ยกเลิกไม่ได้ ให้บันทึกผลเป็นย้อนกลับแทน" };
  await prisma.$transaction([
    prisma.systemChange.update({ where: { id: changeId }, data: { status: "cancelled", cancelReason: t(reason) } }),
    // ลิงก์/การ์ด LINE ที่ส่งไปแล้วใช้ไม่ได้อีก
    prisma.systemChangeApproval.updateMany({ where: { changeId }, data: { tokenHash: null, tokenExpiresAt: null } }),
  ]);
  await logAudit({ entity: "system_change", entityId: changeId, entityRef: c.changeNo, action: "update", byEmail: op.email, summary: `ยกเลิก · ${t(reason)}` });
  revalidate(c.changeNo);
  return { ok: true };
}

/**
 * ลบใบ — ผู้มีสิทธิ์ change:delete ลบได้เฉพาะใบร่าง (ยังไม่เคยส่งให้ใคร) · ใบที่ส่งแล้วเป็นหลักฐาน ลบได้เฉพาะผู้ดูแลระบบ
 * (เช่นใบที่บันทึกไว้ทดสอบ — ผู้ใช้สั่ง 2569-11-13) · ขั้นอนุมัติลบตามด้วย onDelete: Cascade · audit log ของใบยังเก็บไว้
 */
export async function deleteChangeDraft(changeId: number): Promise<Result> {
  const op = await requireCap("change:delete");
  const c = await prisma.systemChange.findUnique({ where: { id: changeId }, select: { changeNo: true, status: true, title: true, submittedAt: true } });
  if (!c) return { ok: false, error: "ไม่พบใบนี้" };
  const isDraft = c.status === "draft" && !c.submittedAt;
  if (!isDraft && !op.isSystemAdmin) return { ok: false, error: "ใบที่ส่งแล้วลบได้เฉพาะผู้ดูแลระบบ ใบอื่นให้ยกเลิกแทน" };
  // ลิงก์/การ์ด LINE ที่ส่งไปแล้วใช้ไม่ได้อีก เพราะแถวขั้นอนุมัติ (tokenHash) หายไปพร้อมกัน
  await prisma.systemChange.delete({ where: { id: changeId } });
  await logAudit({ entity: "system_change", entityId: changeId, entityRef: c.changeNo, action: "delete", byEmail: op.email, summary: `ลบ${isDraft ? "ใบร่าง" : `ใบ (สถานะ ${c.status})`} ${c.changeNo}: ${c.title}` });
  revalidate();
  return { ok: true };
}

export type ChangeSettingsInput = {
  itHeadEmployeeId: number | null; directorEmployeeId: number | null;
  systems: { id?: number; code: string; name: string; description: string | null; ownerEmployeeId: number | null; sortOrder: number; isActive: boolean }[];
};

/** ตั้งผู้อนุมัติและรายชื่อระบบ — ผู้ดูแลระบบเท่านั้น · มีผลกับใบที่ส่งหลังจากนี้ (ใบเดิมเก็บผู้อนุมัติไว้แล้ว) */
export async function saveChangeSettings(input: ChangeSettingsInput): Promise<Result> {
  const op = await requireAdmin();
  const e: Record<string, string> = {};
  const codes = new Set<string>();
  input.systems.forEach((s, i) => {
    const code = t(s.code).toUpperCase();
    if (!/^[A-Z0-9_]{2,30}$/.test(code)) e[`code${i}`] = "รหัสใช้ A–Z 0–9 _ ยาว 2–30 ตัว";
    else if (codes.has(code)) e[`code${i}`] = "รหัสซ้ำกับระบบอื่น";
    codes.add(code);
    if (!t(s.name)) e[`name${i}`] = "กรอกชื่อระบบ";
  });
  if (Object.keys(e).length) return { ok: false, error: "ยังกรอกไม่ครบ", fieldErrors: e };
  const ids = [input.itHeadEmployeeId, input.directorEmployeeId, ...input.systems.map((s) => s.ownerEmployeeId)].filter((x): x is number => x != null);
  if (ids.length) {
    const found = await prisma.employee.count({ where: { id: { in: [...new Set(ids)] } } });
    if (found !== new Set(ids).size) return { ok: false, error: "มีผู้อนุมัติที่ไม่พบในทะเบียนพนักงาน โหลดหน้าใหม่แล้วลองอีกครั้ง" };
  }
  await prisma.$transaction(async (tx) => {
    for (const s of input.systems) {
      const data = { code: t(s.code).toUpperCase(), name: t(s.name).slice(0, 80), description: t(s.description).slice(0, 150) || null, ownerEmployeeId: s.ownerEmployeeId, sortOrder: s.sortOrder, isActive: s.isActive };
      if (s.id) await tx.changeSystem.update({ where: { id: s.id }, data });
      else await tx.changeSystem.create({ data });
    }
  });
  await writeAppSettings({
    [CHANGE_APPROVER_KEYS.itHead]: input.itHeadEmployeeId ? String(input.itHeadEmployeeId) : "",
    [CHANGE_APPROVER_KEYS.director]: input.directorEmployeeId ? String(input.directorEmployeeId) : "",
  });
  await logAudit({ entity: "system_change", action: "update", byEmail: op.email, summary: `ตั้งค่าสายอนุมัติและระบบ (${input.systems.length} ระบบ)` });
  revalidate();
  return { ok: true };
}
