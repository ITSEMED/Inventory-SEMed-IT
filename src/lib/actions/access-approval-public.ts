"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import { logAudit } from "./audit";
import { hashAccessToken } from "@/lib/access-request-token-server";
import { tokenState } from "@/lib/access-request-token";
import { canDecideStep, accessRequestKindLabel, type DecideActor } from "@/lib/access-request-flow";
import { applyStepDecision } from "@/lib/access-request-decide";
import { getClientIp } from "@/lib/client-ip";

type ActionResult = { ok: boolean; error?: string };

/**
 * หน้าอนุมัติผ่านลิงก์เฉพาะกิจ (/approve-access/[token]) — ไม่ต้องล็อกอิน ตัวตนพิสูจน์ด้วยการถือ
 * ลิงก์เท่านั้น (ตกลงกับผู้ใช้แล้ว: เปิดลิงก์กดได้เลยไม่ต้องกรอกอะไรยืนยันซ้ำ)
 *
 * ⚠️ view ที่คืนออกไป **ห้ามมี** national ID / รหัสผ่านเด็ดขาด — ใครถือ URL ก็เปิดหน้านี้ได้
 */
export type PublicApprovalView = {
  requestNo: string;
  kind: "grant" | "modify" | "revoke";
  kindLabel: string;
  fullName: string;
  departmentName: string | null;
  systems: string[];
  reason: string | null;
  stepNo: number;
  stepLabel: string;
  mode: "approve_reject" | "sign_only";
  priorSteps: { label: string; decidedByName: string | null; decidedAt: string | null }[];
  /** ขั้นที่ยังไม่ถึง — ชื่อขั้นอย่างเดียว ให้ผู้อนุมัติเห็นสายอนุมัติทั้งสาย */
  laterSteps: { label: string }[];
};

export type LoadApprovalResult =
  | { ok: true; view: PublicApprovalView }
  | { ok: false; reason: "invalid" | "expired" | "used" | "revoked" | "not_your_turn" | "closed" };

export async function loadApprovalByToken(rawToken: string): Promise<LoadApprovalResult> {
  const tokenHash = hashAccessToken(rawToken);
  const token = await prisma.accessApprovalToken.findUnique({
    where: { tokenHash },
    include: {
      step: true,
      request: { include: { department: { select: { name: true } }, systems: true, steps: { orderBy: { stepNo: "asc" } } } },
    },
  });
  if (!token) return { ok: false, reason: "invalid" };

  const state = tokenState(token, new Date());
  if (state !== "valid") return { ok: false, reason: state };

  // เขียนกลับสถิติการเปิดดู — best-effort ไม่บล็อกการโหลดหน้า · ห่อ after() (promise ลอยๆ ถูก Vercel ตัดทิ้งหลังส่ง response)
  after(() => prisma.accessApprovalToken.update({
    where: { id: token.id },
    data: { viewCount: { increment: 1 }, firstViewedAt: token.firstViewedAt ?? new Date() },
  }).then(() => undefined, () => undefined));

  const { request, step } = token;
  if (request.status !== "pending") return { ok: false, reason: "closed" };
  if (step.decision !== "pending") return { ok: false, reason: "closed" };
  const priorUndecided = request.steps.some((s) => s.stepNo < step.stepNo && s.decision !== "approved");
  if (priorUndecided) return { ok: false, reason: "not_your_turn" };

  return {
    ok: true,
    view: {
      requestNo: request.requestNo,
      kind: request.kind,
      kindLabel: accessRequestKindLabel(request.kind),
      fullName: `${request.titlePrefix ?? ""} ${request.firstName} ${request.lastName}`.trim(),
      departmentName: request.department?.name ?? request.departmentName,
      systems: request.systems.map((s) => s.labelSnapshot),
      reason: request.reason,
      stepNo: step.stepNo,
      stepLabel: step.label,
      mode: step.mode,
      priorSteps: request.steps
        .filter((s) => s.stepNo < step.stepNo)
        .map((s) => ({ label: s.label, decidedByName: s.decidedByName, decidedAt: s.decidedAt?.toISOString() ?? null })),
      laterSteps: request.steps.filter((s) => s.stepNo > step.stepNo).map((s) => ({ label: s.label })),
    },
  };
}

export async function decideByToken(input: {
  rawToken: string;
  approve: boolean;
  note?: string | null;
}): Promise<ActionResult> {
  try {
    // ไม่อนุมัติต้องมีเหตุผลเสมอ — เหมือน decideAccessStep (ปุ่มในระบบ)
    if (!input.approve && !input.note?.trim()) return { ok: false, error: "กรอกเหตุผลที่ไม่อนุมัติ" };
    const tokenHash = hashAccessToken(input.rawToken);
    const token = await prisma.accessApprovalToken.findUnique({
      where: { tokenHash },
      include: { step: true, request: { include: { steps: { orderBy: { stepNo: "asc" } } } } },
    });
    if (!token) return { ok: false, error: "ไม่พบลิงก์นี้" };
    if (tokenState(token, new Date()) !== "valid") return { ok: false, error: "ลิงก์นี้ใช้ไม่ได้แล้ว (หมดอายุ/ใช้ไปแล้ว/ถูกเพิกถอน)" };

    const { request, step } = token;
    const priorSteps = request.steps
      .filter((s) => s.stepNo < step.stepNo)
      .map((s) => ({
        stepNo: s.stepNo, decision: s.decision, approverKind: s.approverKind, capability: s.capability,
        mode: s.mode, allowMagicLink: s.allowMagicLink, approverEmployeeId: null, approverAppUserId: null,
      }));

    const actor: DecideActor = { email: null, employeeId: null, appUserId: null, caps: new Set(), via: "link", tokenStepNo: step.stepNo };
    const gate = canDecideStep({
      step: {
        stepNo: step.stepNo, decision: step.decision, approverKind: step.approverKind, capability: step.capability,
        mode: step.mode, allowMagicLink: step.allowMagicLink, approverEmployeeId: null, approverAppUserId: null,
      },
      priorSteps,
      requestStatus: request.status,
      approve: input.approve,
      actor,
    });
    if (!gate.ok) return { ok: false, error: gate.reason };

    const h = await headers();
    const ip = getClientIp(h);
    const ua = h.get("user-agent")?.slice(0, 255) ?? null;

    // ประทับผลก่อน แล้วค่อยตีตราโทเคนว่าใช้แล้ว — ถ้าสลับลำดับกันแล้วขั้นตอนประทับผลพัง (เช่น DB
    // แวบ) โทเคนจะกลายเป็น "ใช้ไปแล้ว" ทั้งที่ยังไม่มีผลอะไรเกิดขึ้นจริง กดซ้ำไม่ได้อีกเลย
    await applyStepDecision({
      requestId: request.id,
      requestStatus: request.status,
      requestKind: request.kind,
      step,
      allSteps: request.steps,
      approve: input.approve,
      actor: { via: "link", email: null, employeeId: null, name: token.issuedToName, title: step.printedTitle, ip, userAgent: ua },
      note: input.note,
    });
    await prisma.accessApprovalToken.update({ where: { id: token.id }, data: { usedAt: new Date() } });

    await logAudit({
      entity: "access_request", entityId: request.id, entityRef: request.requestNo, action: "update",
      summary: `${input.approve ? "อนุมัติ" : "ไม่อนุมัติ"}ผ่านลิงก์เฉพาะกิจ ขั้นที่ ${step.stepNo} (${step.label})`,
    });
    // ชุดเดียวกับ revalidate() ใน actions/access-requests.ts — /access-requests ครอบ unstable_cache
    revalidatePath("/access-requests", "layout");
    updateTag(PAGE_CACHE_TAGS.accessRequests);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
