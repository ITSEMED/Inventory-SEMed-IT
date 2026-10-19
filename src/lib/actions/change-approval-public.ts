"use server";

import { prisma } from "@/lib/prisma";
import { logAudit } from "./audit";
import { hashAccessToken } from "@/lib/access-request-token-server";
import { CHANGE_TYPE_TH, IMPACT_TH, LIKELIHOOD_TH, RISK_TH, fmtChangeMinutes, isLevel } from "@/lib/changes";
import { applyChangeDecision, fmtThDate, fmtThTime, isSameEmail, sendLineForActiveChangeStep } from "@/lib/changes-server";

/**
 * อนุมัติใบขอเปลี่ยนแปลงผ่านลิงก์เฉพาะกิจ (/approve-change/[token]) และปุ่มในการ์ด LINE — ไม่ต้องล็อกอิน
 * ตัวตนพิสูจน์ด้วยการถือโทเคน (32 ไบต์สุ่ม เก็บเฉพาะแฮช อายุ 7 วัน ใช้ได้ครั้งเดียว) แบบเดียวกับลิงก์อนุมัติใบขอสิทธิ์
 * เหตุผล: เจ้าของระบบ/ผู้อำนวยการส่วนใหญ่ไม่มีบัญชีในระบบนี้
 */
export type PublicChangeView = {
  changeNo: string; title: string; systemName: string; typeLabel: string; riskLabel: string;
  impactLabel: string; likelihoodLabel: string; whenLabel: string; durationLabel: string; downtimeLabel: string;
  implementerName: string; reason: string; plan: string; testPlan: string; rollbackPlan: string; rollbackLabel: string;
  userNotice: string | null; stepNo: number; stepLabel: string; retroactive: boolean;
  priorSteps: { label: string; decidedByName: string | null; decidedAt: string | null }[];
  laterSteps: { label: string }[];
};
export type LoadChangeApprovalResult =
  | { ok: true; view: PublicChangeView }
  | { ok: false; reason: "invalid" | "expired" | "closed" | "not_your_turn" | "self" };

async function findStep(rawToken: string) {
  if (!/^[A-Za-z0-9_-]{20,}$/.test(rawToken)) return null;
  return prisma.systemChangeApproval.findUnique({
    where: { tokenHash: hashAccessToken(rawToken) },
    include: {
      approver: { select: { appUser: { select: { email: true } } } },
      change: { include: { system: { select: { name: true } }, approvals: { orderBy: { stepNo: "asc" } } } },
    },
  });
}
type Found = NonNullable<Awaited<ReturnType<typeof findStep>>>;

function gate(step: Found): "ok" | "expired" | "closed" | "not_your_turn" | "self" {
  if (!step.tokenExpiresAt || step.tokenExpiresAt.getTime() <= Date.now()) return "expired";
  // ผู้อนุมัติของขั้นนี้คือผู้ลงมือเอง — อนุมัติผ่านลิงก์ไม่ได้ ให้ผู้ดูแลระบบอนุมัติแทนในระบบ
  if (isSameEmail(step.approver?.appUser?.email, step.change.implementerEmail)) return "self";
  if (step.decision !== "pending") return "closed";
  const c = step.change;
  // ขั้นปกติ: ใบต้องยังรออนุมัติ · ขั้นย้อนหลังของงานฉุกเฉิน: ใบกำลังลงมือหรือเสร็จแล้วก็ได้
  if (step.retroactive ? !["in_progress", "done"].includes(c.status) : c.status !== "pending") return "closed";
  if (c.approvals.some((a) => a.stepNo < step.stepNo && a.decision !== "approved")) return "not_your_turn";
  return "ok";
}

export async function loadChangeApprovalByToken(rawToken: string): Promise<LoadChangeApprovalResult> {
  const step = await findStep(rawToken);
  if (!step) return { ok: false, reason: "invalid" };
  const g = gate(step);
  if (g !== "ok") return { ok: false, reason: g };
  const c = step.change;
  const lvl = (n: number) => (isLevel(n) ? n : 1);
  return {
    ok: true,
    view: {
      changeNo: c.changeNo, title: c.title, systemName: c.system.name,
      typeLabel: CHANGE_TYPE_TH[c.changeType as keyof typeof CHANGE_TYPE_TH] ?? c.changeType, riskLabel: RISK_TH[lvl(c.riskLevel)],
      impactLabel: IMPACT_TH[lvl(c.impact)], likelihoodLabel: LIKELIHOOD_TH[lvl(c.likelihood)],
      whenLabel: `${fmtThDate(c.plannedStart)} ${fmtThTime(c.plannedStart)} น.`, durationLabel: fmtChangeMinutes(c.plannedMinutes),
      downtimeLabel: fmtChangeMinutes(c.downtimeMinutes, "ไม่หยุด"), implementerName: c.implementerName,
      reason: c.reason, plan: c.plan, testPlan: c.testPlan, rollbackPlan: c.rollbackPlan, rollbackLabel: fmtChangeMinutes(c.rollbackMinutes),
      userNotice: c.userNotice, stepNo: step.stepNo, stepLabel: step.label, retroactive: step.retroactive,
      priorSteps: c.approvals.filter((a) => a.stepNo < step.stepNo).map((a) => ({ label: a.label, decidedByName: a.decidedByName, decidedAt: a.decidedAt?.toISOString() ?? null })),
      laterSteps: c.approvals.filter((a) => a.stepNo > step.stepNo).map((a) => ({ label: a.label })),
    },
  };
}

export async function decideChangeByToken(input: { rawToken: string; approve: boolean; note?: string | null; via?: "link" | "line" }): Promise<{ ok: boolean; error?: string }> {
  try {
    const note = (input.note ?? "").trim() || null;
    if (!input.approve && !note) return { ok: false, error: "กรอกเหตุผลที่ไม่อนุมัติ" };
    const step = await findStep(input.rawToken);
    if (!step) return { ok: false, error: "ไม่พบลิงก์นี้" };
    const g = gate(step);
    if (g !== "ok") return { ok: false, error: g === "expired" ? "ลิงก์นี้หมดอายุแล้ว ติดต่อฝ่าย IT ให้ส่งใหม่" : g === "not_your_turn" ? "ยังไม่ถึงขั้นของคุณ" : g === "self" ? "คุณเป็นผู้ลงมือของใบนี้ อนุมัติเองไม่ได้ ผู้ดูแลระบบจะอนุมัติแทน" : "ใบนี้ตัดสินไปแล้วหรือปิดแล้ว" };
    const approver = step.approverEmployeeId ? await prisma.employee.findUnique({ where: { id: step.approverEmployeeId }, select: { fullName: true } }) : null;
    const r = await applyChangeDecision({
      changeId: step.changeId, stepId: step.id, approve: input.approve, note,
      actor: { name: approver?.fullName ?? null, email: null, via: input.via ?? "link" },
    });
    if (!r.ok) return { ok: false, error: r.error };
    await logAudit({
      entity: "system_change", entityId: step.changeId, entityRef: step.change.changeNo, action: "update",
      summary: `${input.approve ? "อนุมัติ" : "ไม่อนุมัติ"}ผ่าน${input.via === "line" ? "การ์ด LINE" : "ลิงก์"} ขั้น ${step.stepNo} (${step.label})${note ? ` · ${note}` : ""}`,
    });
    if (r.nextPending) await sendLineForActiveChangeStep(step.changeId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

