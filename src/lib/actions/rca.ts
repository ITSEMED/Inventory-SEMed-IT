"use server";

import { revalidatePath } from "next/cache";
import { Prisma, type CapaKind, type CapaStatus, type RcaStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { thDateKey } from "@/lib/business-hours";
import {
  actionsToCancelWithCase, appendDueHistory, assessActionDraft, assessActionTransition, assessCaseTransition,
  isSelfVerified, normalizeFishbone, normalizeWhys,
} from "@/lib/rca/rca.pure";
import { nextRcaNo, thaiYearBE } from "@/lib/rca/rca-no";

/**
 * RCA + CAPA — server actions (ออกแบบ 2569-10-02 ดู docs/ux-review-backlog.md หัวข้อ 9)
 *
 * ทุก export ในไฟล์นี้เป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้ → requireCap("rca:update") ก่อนแตะข้อมูลทุกตัว
 * และ logAudit ทุก mutation (entity "rca_case" / "capa_action" — /logs กรอง prefix `rca*` ได้)
 * ตรรกะตัดสิน (อนุญาตไหม/ข้อความ error) อยู่ที่ src/lib/rca/rca.pure.ts ทั้งหมด — ที่นี่แค่ดึงข้อมูล+เขียน
 * ทำทุกอย่างที่เปลี่ยนสถานะแบบ compare-and-set (updateMany where status = ค่าเดิม) กันสองแท็บกดพร้อมกัน
 *
 * ไฟล์ "use server" export ได้เฉพาะ async function — ค่าคงที่/ฟังก์ชันล้วนอยู่ที่ src/lib/rca/*
 */

type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

const dateFromKey = (key: string): Date => new Date(`${key}T00:00:00.000Z`);
const keyOfDate = (d: Date): string => d.toISOString().slice(0, 10);
const isKey = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

function revalidateRca(caseNo?: string) {
  revalidatePath("/rca");
  if (caseNo) revalidatePath(`/rca/${caseNo}`);
}

/** ผู้รับผิดชอบต้องเป็น AppUser ที่ยังใช้งานอยู่และมีสิทธิ์จัดการ RCA (rca:update หรือผู้ดูแลระบบ) — ไม่ใช่ Employee.email (สะกดไม่ตรงกันเคยเกิดจริง) */
async function resolveOwner(email: string): Promise<{ email: string } | null> {
  const u = await prisma.appUser.findFirst({
    where: { email: { equals: email.trim(), mode: "insensitive" }, isActive: true, roleAssignments: { some: { role: { OR: [{ isSystemAdmin: true }, { capabilities: { some: { capability: "rca:update" } } }] } } } },
    select: { email: true },
  });
  return u;
}

// ── เรื่อง RCA ─────────────────────────────────────────────────────────────────────────────

export type CreateRcaInput = {
  title: string;
  problem: string;
  ownerEmail: string;
  assetId?: number | null;
  repairTicketId?: number | null;
  repairRequestId?: number | null;
  incidentId?: number | null;
  problemNoteId?: number | null;
  parentCaseId?: number | null;
};

export async function createRcaCase(input: CreateRcaInput): Promise<ActionResult<{ id: number; caseNo: string }>> {
  try {
    const op = await requireCap("rca:create");
    const title = input.title.trim();
    const problem = input.problem.trim();
    if (!title) return { ok: false, error: "กรอกชื่อเรื่อง" };
    if (!problem) return { ok: false, error: "อธิบายปัญหาที่เกิดขึ้น" };
    const owner = await resolveOwner(input.ownerEmail);
    if (!owner) return { ok: false, error: "ผู้รับผิดชอบต้องเป็นผู้ใช้ระบบ (เจ้าหน้าที่/แอดมิน) ที่ยังใช้งานอยู่" };

    // ลิงก์ต้นเรื่อง — ตรวจว่ามีจริง + เก็บชื่ออุปกรณ์ ณ ตอนเปิดเรื่อง (แสดงได้แม้ asset ถูกลบถาวรทีหลัง)
    let assetId = input.assetId ?? null;
    let assetLabel: string | null = null;
    const ticket = input.repairTicketId
      ? await prisma.repairTicket.findUnique({ where: { id: input.repairTicketId }, select: { id: true, assetId: true } })
      : null;
    if (input.repairTicketId && !ticket) return { ok: false, error: "ไม่พบใบซ่อมที่อ้างถึง" };
    if (!assetId && ticket) assetId = ticket.assetId;
    if (assetId) {
      const a = await prisma.asset.findUnique({ where: { id: assetId }, select: { assetId: true, deviceName: true, brand: true } });
      if (!a) return { ok: false, error: "ไม่พบอุปกรณ์ที่อ้างถึง" };
      assetLabel = `${a.assetId} · ${a.deviceName ?? a.brand ?? ""}`.trim().slice(0, 200);
    }
    if (input.parentCaseId) {
      const parent = await prisma.rcaCase.findUnique({ where: { id: input.parentCaseId }, select: { id: true } });
      if (!parent) return { ok: false, error: "ไม่พบเรื่องเดิมที่อ้างถึง" };
    }

    const yearBE = thaiYearBE(new Date());
    for (let attempt = 0; attempt < 5; attempt++) {
      // รวมแถวที่ soft-delete ด้วย (ไม่กรอง deletedAt) — unique constraint จองเลขข้ามแถวที่ลบ
      const existing = await prisma.rcaCase.findMany({ where: { caseNo: { startsWith: `RCA-${yearBE}-` } }, select: { caseNo: true } });
      const caseNo = nextRcaNo(existing.map((e) => e.caseNo), yearBE);
      try {
        const created = await prisma.rcaCase.create({
          data: {
            caseNo, title: title.slice(0, 200), problem, ownerEmail: owner.email, createdByEmail: op.email,
            assetId, assetLabel,
            repairTicketId: input.repairTicketId ?? null, repairRequestId: input.repairRequestId ?? null,
            incidentId: input.incidentId ?? null, problemNoteId: input.problemNoteId ?? null,
            parentCaseId: input.parentCaseId ?? null,
          },
        });
        await logAudit({ entity: "rca_case", entityId: created.id, entityRef: caseNo, action: "create", byEmail: op.email, summary: `เปิดเรื่อง RCA: ${title}` });
        revalidateRca(caseNo);
        return { ok: true, id: created.id, caseNo };
      } catch (e) {
        if ((e as { code?: string }).code === "P2002") continue; // เลขชนกับอีกคนที่กดพร้อมกัน → ออกเลขใหม่
        throw e;
      }
    }
    return { ok: false, error: "ออกเลขที่เรื่องไม่สำเร็จ (มีคนสร้างพร้อมกันหลายราย) ลองใหม่อีกครั้ง" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** บันทึกผลวิเคราะห์ (ชื่อเรื่อง/ปัญหา/5 Why/ก้างปลา/สาเหตุราก/ผู้รับผิดชอบ) — ทุกคนที่มี rca:write แก้ได้ (ตัดสินใจ 2569-10-02)
 *  คนบันทึกทีหลังทับคนก่อน (last-write-wins) แต่ audit เก็บว่าใครแก้ */
export async function saveRcaAnalysis(id: number, input: {
  title: string; problem: string; whys: unknown; fishbone: unknown; rootCause: string | null; ownerEmail: string;
}): Promise<ActionResult> {
  try {
    const op = await requireCap("rca:update");
    const c = await prisma.rcaCase.findUnique({ where: { id }, select: { id: true, caseNo: true, status: true, deletedAt: true } });
    if (!c || c.deletedAt) return { ok: false, error: "ไม่พบเรื่องนี้" };
    if (c.status === "closed" || c.status === "cancelled") return { ok: false, error: "เรื่องนี้ปิดหรือยกเลิกแล้ว — เปิดเรื่องซ้ำก่อนจึงแก้ได้" };
    if (!input.title.trim()) return { ok: false, error: "กรอกชื่อเรื่อง" };
    if (!input.problem.trim()) return { ok: false, error: "อธิบายปัญหาที่เกิดขึ้น" };
    const owner = await resolveOwner(input.ownerEmail);
    if (!owner) return { ok: false, error: "ผู้รับผิดชอบต้องเป็นผู้ใช้ระบบ (เจ้าหน้าที่/แอดมิน) ที่ยังใช้งานอยู่" };
    await prisma.rcaCase.update({
      where: { id },
      data: {
        title: input.title.trim().slice(0, 200), problem: input.problem.trim(),
        whys: normalizeWhys(input.whys) as unknown as Prisma.InputJsonValue,
        fishbone: normalizeFishbone(input.fishbone) as unknown as Prisma.InputJsonValue,
        rootCause: input.rootCause?.trim() || null, ownerEmail: owner.email,
      },
    });
    await logAudit({ entity: "rca_case", entityId: id, entityRef: c.caseNo, action: "update", byEmail: op.email, summary: "แก้ไขผลวิเคราะห์ (5 Why / ก้างปลา / สาเหตุราก)" });
    revalidateRca(c.caseNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function transitionRcaCase(id: number, to: RcaStatus, opts?: { reason?: string | null; closeSummary?: string | null }): Promise<ActionResult> {
  try {
    const op = await requireCap("rca:update");
    const result = await prisma.$transaction(async (tx) => {
      const c = await tx.rcaCase.findUnique({ where: { id }, include: { actions: { select: { id: true, status: true } } } });
      if (!c || c.deletedAt) return { error: "ไม่พบเรื่องนี้" } as const;
      const err = assessCaseTransition({
        from: c.status, to, rootCause: c.rootCause, actionStatuses: c.actions.map((a) => a.status),
        isAdmin: op.isSystemAdmin, closeSummary: opts?.closeSummary, reason: opts?.reason,
      });
      if (err) return { error: err } as const;

      const data: Prisma.RcaCaseUncheckedUpdateManyInput = { status: to };
      if (to === "closed") { data.closedAt = new Date(); data.closedByEmail = op.email; data.closeSummary = opts!.closeSummary!.trim(); }
      if (c.status === "closed") { data.closedAt = null; data.closedByEmail = null; data.closeSummary = null; }
      if (to === "cancelled") data.cancelReason = opts!.reason!.trim();
      if (c.status === "cancelled") data.cancelReason = null;
      // compare-and-set: กดซ้ำ/สองแท็บพร้อมกัน → คนที่สองได้ count 0
      const claimed = await tx.rcaCase.updateMany({ where: { id, status: c.status }, data });
      if (claimed.count === 0) return { error: "สถานะเรื่องนี้เพิ่งถูกเปลี่ยนโดยอีกคน — รีเฟรชหน้าแล้วลองใหม่" } as const;

      // ยกเลิกเรื่อง → ยกเลิกมาตรการที่ยังไม่จบทั้งหมดใน transaction เดียวกัน
      if (to === "cancelled") {
        const ids = actionsToCancelWithCase(c.actions);
        if (ids.length > 0) {
          await tx.capaAction.updateMany({ where: { id: { in: ids } }, data: { status: "cancelled", cancelReason: `ยกเลิกตามเรื่อง: ${opts!.reason!.trim()}` } });
        }
      }
      return { ok: true, caseNo: c.caseNo, from: c.status } as const;
    });
    if ("error" in result) return { ok: false, error: String(result.error) };
    await logAudit({
      entity: "rca_case", entityId: id, entityRef: result.caseNo, action: "update", byEmail: op.email,
      summary: `เปลี่ยนสถานะ ${result.from} → ${to}${opts?.reason ? ` · เหตุผล: ${opts.reason.trim()}` : ""}`,
    });
    revalidateRca(result.caseNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteRcaCase(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("rca:delete");
    const c = await prisma.rcaCase.findUnique({ where: { id }, select: { caseNo: true, deletedAt: true } });
    if (!c || c.deletedAt) return { ok: false, error: "ไม่พบเรื่องนี้" };
    await prisma.rcaCase.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "rca_case", entityId: id, entityRef: c.caseNo, action: "delete", byEmail: op.email, summary: "ลบเรื่อง RCA (กู้คืนได้จากถังขยะ)" });
    revalidateRca(c.caseNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ── มาตรการ CAPA ───────────────────────────────────────────────────────────────────────────

export type CapaInput = {
  kind: CapaKind;
  title: string;
  detail?: string | null;
  addressesCause?: string | null;
  ownerEmail: string;
  dueDate: string; // yyyy-mm-dd
  successCriteria?: string | null;
  verifyAfterDate?: string | null;
  /** เหตุผลเลื่อนกำหนด (ถ้าแก้ dueDate ของมาตรการที่มีอยู่) */
  dueChangeReason?: string | null;
};

export async function saveCapaAction(caseId: number, input: CapaInput, actionId?: number): Promise<ActionResult<{ id: number }>> {
  try {
    const op = await requireCap("rca:update");
    const c = await prisma.rcaCase.findUnique({ where: { id: caseId }, select: { id: true, caseNo: true, status: true, deletedAt: true } });
    if (!c || c.deletedAt) return { ok: false, error: "ไม่พบเรื่องนี้" };
    if (c.status === "closed" || c.status === "cancelled") return { ok: false, error: "เรื่องนี้ปิดหรือยกเลิกแล้ว — เปิดเรื่องซ้ำก่อนจึงแก้มาตรการได้" };
    const draftErr = assessActionDraft({
      kind: input.kind, title: input.title, ownerEmail: input.ownerEmail, dueDateKey: isKey(input.dueDate) ? input.dueDate : null,
      successCriteria: input.successCriteria, verifyAfterDateKey: isKey(input.verifyAfterDate) ? input.verifyAfterDate : null,
    });
    if (draftErr) return { ok: false, error: draftErr };
    const owner = await resolveOwner(input.ownerEmail);
    if (!owner) return { ok: false, error: "ผู้รับผิดชอบต้องเป็นผู้ใช้ระบบ (เจ้าหน้าที่/แอดมิน) ที่ยังใช้งานอยู่" };

    const fields = {
      kind: input.kind, title: input.title.trim().slice(0, 300), detail: input.detail?.trim() || null,
      addressesCause: input.addressesCause?.trim().slice(0, 300) || null, ownerEmail: owner.email, dueDate: dateFromKey(input.dueDate),
      successCriteria: input.kind === "preventive" ? input.successCriteria!.trim() : input.successCriteria?.trim() || null,
      verifyAfterDate: isKey(input.verifyAfterDate) ? dateFromKey(input.verifyAfterDate) : null,
    };

    if (actionId == null) {
      const max = await prisma.capaAction.aggregate({ where: { rcaCaseId: caseId }, _max: { sortOrder: true } });
      const created = await prisma.capaAction.create({ data: { ...fields, rcaCaseId: caseId, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
      await logAudit({ entity: "capa_action", entityId: created.id, entityRef: c.caseNo, action: "create", byEmail: op.email, summary: `เพิ่มมาตรการ (${input.kind}): ${fields.title}` });
      revalidateRca(c.caseNo);
      return { ok: true, id: created.id };
    }

    const cur = await prisma.capaAction.findUnique({ where: { id: actionId } });
    if (!cur || cur.rcaCaseId !== caseId) return { ok: false, error: "ไม่พบมาตรการนี้" };
    if (cur.status === "verified" || cur.status === "cancelled") return { ok: false, error: "มาตรการที่ตรวจผลแล้วหรือยกเลิกแล้วแก้ไม่ได้ — เปิดทบทวนใหม่ก่อน" };
    const history = appendDueHistory(cur.dueDateHistory, {
      from: keyOfDate(cur.dueDate), to: input.dueDate, byEmail: op.email ?? "", at: new Date().toISOString(),
      ...(input.dueChangeReason?.trim() ? { reason: input.dueChangeReason.trim() } : {}),
    });
    const dueChanged = history.length !== (Array.isArray(cur.dueDateHistory) ? cur.dueDateHistory.length : 0);
    if (dueChanged && !input.dueChangeReason?.trim()) return { ok: false, error: "กรอกเหตุผลที่เลื่อนกำหนดเสร็จ" };
    await prisma.capaAction.update({ where: { id: actionId }, data: { ...fields, dueDateHistory: history as unknown as Prisma.InputJsonValue } });
    await logAudit({
      entity: "capa_action", entityId: actionId, entityRef: c.caseNo, action: "update", byEmail: op.email,
      summary: `แก้ไขมาตรการ: ${fields.title}${dueChanged ? ` · เลื่อนกำหนด ${keyOfDate(cur.dueDate)} → ${input.dueDate} (${input.dueChangeReason!.trim()})` : ""}`,
    });
    revalidateRca(c.caseNo);
    return { ok: true, id: actionId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function transitionCapaAction(
  actionId: number,
  to: CapaStatus,
  opts?: { note?: string | null; evidenceNote?: string | null },
): Promise<ActionResult> {
  try {
    const op = await requireCap("rca:update");
    const result = await prisma.$transaction(async (tx) => {
      const a = await tx.capaAction.findUnique({
        where: { id: actionId },
        include: { rcaCase: { select: { caseNo: true, status: true, deletedAt: true } }, _count: { select: { attachments: true } } },
      });
      if (!a || a.rcaCase.deletedAt) return { error: "ไม่พบมาตรการนี้" } as const;
      const evidenceNote = opts?.evidenceNote?.trim() || a.evidenceNote;
      const err = assessActionTransition({
        from: a.status, to, kind: a.kind, evidenceNote, attachmentCount: a._count.attachments,
        successCriteria: a.successCriteria, verifyAfterDateKey: a.verifyAfterDate ? keyOfDate(a.verifyAfterDate) : null,
        todayKey: thDateKey(new Date()), note: opts?.note, caseStatus: a.rcaCase.status,
      });
      if (err) return { error: err } as const;

      const now = new Date();
      const note = opts?.note?.trim() || null;
      const data: Prisma.CapaActionUncheckedUpdateManyInput = { status: to };
      if (to === "done_pending_verify") { data.doneAt = now; data.evidenceNote = evidenceNote; }
      if (to === "verified") { data.verifiedAt = now; data.verifiedByEmail = op.email; data.verifyNote = note; }
      if (a.status === "done_pending_verify" && to === "in_progress") { data.doneAt = null; data.verifyNote = `ตรวจผลไม่ผ่าน: ${note}`; }
      if (a.status === "verified" && to === "in_progress") { data.doneAt = null; data.verifiedAt = null; data.verifiedByEmail = null; data.verifyNote = null; }
      if (to === "cancelled") data.cancelReason = note;
      if (a.status === "cancelled") data.cancelReason = null;
      const claimed = await tx.capaAction.updateMany({ where: { id: actionId, status: a.status }, data });
      if (claimed.count === 0) return { error: "สถานะมาตรการนี้เพิ่งถูกเปลี่ยนโดยอีกคน — รีเฟรชหน้าแล้วลองใหม่" } as const;
      return { ok: true, caseNo: a.rcaCase.caseNo, title: a.title, from: a.status, self: to === "verified" && isSelfVerified({ ownerEmail: a.ownerEmail, verifiedByEmail: op.email }) } as const;
    });
    if ("error" in result) return { ok: false, error: String(result.error) };
    await logAudit({
      entity: "capa_action", entityId: actionId, entityRef: result.caseNo, action: "update", byEmail: op.email,
      summary: `มาตรการ "${result.title}" ${result.from} → ${to}${result.self ? " (ตรวจผลโดยผู้ดำเนินการเอง)" : ""}${opts?.note ? ` · ${opts.note.trim()}` : ""}`,
    });
    revalidateRca(result.caseNo);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
