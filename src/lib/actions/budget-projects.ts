"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth, hasCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import { SLOTS_PER_YEAR, slotLabel } from "@/lib/utils/project-weeks";
import { projectStamp, isProjectLocked, canMarkActual, canTransitionTo } from "@/lib/budget-project-flow";
import { parseImportRows, type RawRow } from "@/lib/budget-project-import";
import { checkExpenseProjectLink } from "@/lib/budget-expense-link";
import type { BudgetDocStatus, BudgetProjectIssueStatus } from "@prisma/client";

/**
 * Server actions ของโมดูลโครงการ — แยกจาก actions/budget.ts (ที่ยาว ~283 บรรทัดแล้ว)
 * เพราะเป็นคนละเรื่องกัน: ไฟล์นั้นคุมแผนงบ/เบิกจ่าย ไฟล์นี้คุมกิจกรรม/ผลรายสัปดาห์/อนุมัติ/ปัญหา
 */

type ActionResult = { ok: boolean; error?: string };

/** โครงการที่อนุมัติแล้วแก้ไม่ได้ ต้องยื่นคำขอแก้ไขก่อน — ยกเว้นคนมีสิทธิ์อนุมัติ (เปิดแผนกลับไปแก้เอง) */
async function assertProjectEditable(docStatus: BudgetDocStatus) {
  if (isProjectLocked(docStatus)) await requireCap("budget:approve");
}

async function loadProjectForEdit(projectId: number) {
  const project = await prisma.budgetProject.findUnique({
    where: { id: projectId, deletedAt: null },
    select: { id: true, name: true, docStatus: true, fiscalYearBE: true },
  });
  if (!project) throw new Error("ไม่พบโครงการ");
  return project;
}

// ─── กิจกรรมย่อย ─────────────────────────────────────────────────────────────

/** เดินสายโซ่ dependsOnActivityId จาก startId ว่าจะย้อนมาเจอ targetId เอง (วนลูป) ไหม
    ใช้ตอนจะตั้ง targetId เป็นกิจกรรมที่ startId ต้องทำก่อน — ถ้าเจอ = ห้ามตั้ง */
async function wouldCreateDependencyCycle(startId: number, targetId: number): Promise<boolean> {
  let cur: number | null = startId;
  const seen = new Set<number>();
  while (cur != null) {
    if (cur === targetId) return true;
    if (seen.has(cur)) return false; // กันวนลูปไม่รู้จบถ้าข้อมูลเดิมเสียอยู่แล้ว
    seen.add(cur);
    const row: { dependsOnActivityId: number | null } | null = await prisma.budgetProjectActivity.findUnique({
      where: { id: cur }, select: { dependsOnActivityId: true },
    });
    cur = row?.dependsOnActivityId ?? null;
  }
  return false;
}

export async function upsertProjectActivity(input: {
  id?: number;
  projectId: number;
  name: string;
  detail?: string | null;
  picEmail?: string | null;
  startDate: string;
  targetDate: string;
  isMilestone?: boolean;
  dependsOnActivityId?: number | null;
}): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireCap("budget:update");
    if (!input.name?.trim()) return { ok: false, error: "กรุณาระบุชื่อกิจกรรม" };
    if (!input.startDate || !input.targetDate) return { ok: false, error: "กรุณาระบุวันเริ่มและวันเป้าหมาย" };
    const start = parseDateInput(input.startDate);
    const target = parseDateInput(input.targetDate);
    if (!start || !target) return { ok: false, error: "รูปแบบวันที่ไม่ถูกต้อง" };
    if (target < start) return { ok: false, error: "วันเป้าหมายต้องไม่มาก่อนวันเริ่ม" };

    const project = await loadProjectForEdit(input.projectId);
    await assertProjectEditable(project.docStatus);

    let dependsOnActivityId: number | null = null;
    if (input.dependsOnActivityId != null) {
      if (input.id != null && input.dependsOnActivityId === input.id) {
        return { ok: false, error: "กิจกรรมพึ่งพาตัวเองไม่ได้" };
      }
      const dep = await prisma.budgetProjectActivity.findUnique({
        where: { id: input.dependsOnActivityId }, select: { projectId: true },
      });
      if (!dep || dep.projectId !== input.projectId) {
        return { ok: false, error: "กิจกรรมที่ต้องทำก่อนต้องอยู่โครงการเดียวกัน" };
      }
      if (input.id != null && await wouldCreateDependencyCycle(input.dependsOnActivityId, input.id)) {
        return { ok: false, error: "ตั้งค่านี้จะทำให้เกิดการพึ่งพากันเป็นวงกลม" };
      }
      dependsOnActivityId = input.dependsOnActivityId;
    }

    // ฟิลด์เนื้อหาล้วน — **ไม่มี projectId** โดยตั้งใจ ดูเหตุผลที่ path แก้ไขด้านล่าง
    const data = {
      name: input.name.trim(),
      detail: input.detail?.trim() || null,
      picEmail: input.picEmail?.trim() || null,
      startDate: start,
      targetDate: target,
      isMilestone: input.isMilestone ?? false,
      dependsOnActivityId,
    };

    if (input.id) {
      // ⚠️ ต้องโหลดกิจกรรมจริงมาตรวจก่อนเสมอ — เดิมตรวจสิทธิ์จาก input.projectId ที่ผู้ใช้ส่งมาเอง
      // แล้ว update ด้วย input.id ที่ผู้ใช้ส่งมาเองเช่นกัน โดยไม่เคยดูว่ากิจกรรมนั้นอยู่โครงการไหน
      // = ส่ง id ของกิจกรรมในโครงการที่ "อนุมัติแล้ว/ล็อก" คู่กับ projectId ของโครงการร่างที่ตัวเองมีสิทธิ์
      // ผ่านด่านได้ทั้งที่ไม่ควร แล้วยัง reparent กิจกรรม (พร้อมผลรายสัปดาห์ทั้งหมด) ข้ามโครงการได้ด้วย
      const existing = await prisma.budgetProjectActivity.findUnique({
        where: { id: input.id },
        select: { projectId: true, project: { select: { docStatus: true } } },
      });
      if (!existing) return { ok: false, error: "ไม่พบกิจกรรม" };
      if (existing.projectId !== input.projectId) return { ok: false, error: "กิจกรรมนี้ไม่ได้อยู่ในโครงการที่ระบุ" };
      await assertProjectEditable(existing.project.docStatus);

      await prisma.budgetProjectActivity.update({ where: { id: input.id }, data });
      await logAudit({ entity: "budget_project_activity", entityId: input.id, action: "update", byEmail: op.email, summary: `แก้ไขกิจกรรม "${data.name}" ในโครงการ "${project.name}"` });
      revalidatePath("/budget", "layout");
      return { ok: true, id: input.id };
    }
    const maxOrder = await prisma.budgetProjectActivity.aggregate({ where: { projectId: input.projectId }, _max: { sortOrder: true } });
    const row = await prisma.budgetProjectActivity.create({ data: { ...data, projectId: input.projectId, sortOrder: (maxOrder._max.sortOrder ?? 0) + 1 } });
    await logAudit({ entity: "budget_project_activity", entityId: row.id, action: "create", byEmail: op.email, summary: `เพิ่มกิจกรรม "${data.name}" ในโครงการ "${project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteProjectActivity(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:delete");
    const activity = await prisma.budgetProjectActivity.findUnique({
      where: { id },
      select: { name: true, project: { select: { name: true, docStatus: true, deletedAt: true } } },
    });
    // โครงการในถังขยะแก้ไม่ได้ (ทุก query ของโมดูลนี้ต้องกรอง deletedAt — เดิมจุดนี้กับ move/toggle ลืม)
    if (!activity || activity.project.deletedAt) return { ok: false, error: "ไม่พบกิจกรรม" };
    await assertProjectEditable(activity.project.docStatus);
    // ช่องผลจริงถูกลบตามด้วย onDelete: Cascade — ตั้งใจ เพราะผลรายสัปดาห์ไม่มีความหมายถ้าไม่มีกิจกรรม
    await prisma.budgetProjectActivity.delete({ where: { id } });
    await logAudit({ entity: "budget_project_activity", entityId: id, action: "delete", byEmail: op.email, summary: `ลบกิจกรรม "${activity.name}" จากโครงการ "${activity.project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ขึ้น/ลงลำดับกิจกรรมในตาราง — สลับ sortOrder กับกิจกรรมข้างเคียง (เรียงตาม sortOrder,id เดียวกับ
    ที่ทุกหน้าจอใช้อ่าน) ไม่กระทบวันที่/แผนใดๆ เป็นแค่ลำดับแสดงผล */
export async function moveProjectActivity(id: number, direction: "up" | "down"): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:update");
    const activity = await prisma.budgetProjectActivity.findUnique({
      where: { id },
      select: { projectId: true, sortOrder: true, project: { select: { name: true, docStatus: true, deletedAt: true } } },
    });
    if (!activity || activity.project.deletedAt) return { ok: false, error: "ไม่พบกิจกรรม" };
    await assertProjectEditable(activity.project.docStatus);

    const siblings = await prisma.budgetProjectActivity.findMany({
      where: { projectId: activity.projectId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, sortOrder: true },
    });
    const idx = siblings.findIndex((s) => s.id === id);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return { ok: true }; // อยู่หัว/ท้ายอยู่แล้ว เงียบๆ ไม่ error

    const a = siblings[idx];
    const b = siblings[swapIdx];
    await prisma.$transaction([
      prisma.budgetProjectActivity.update({ where: { id: a.id }, data: { sortOrder: b.sortOrder } }),
      prisma.budgetProjectActivity.update({ where: { id: b.id }, data: { sortOrder: a.sortOrder } }),
    ]);
    await logAudit({ entity: "budget_project_activity", entityId: id, action: "update", byEmail: op.email, summary: `ย้ายลำดับกิจกรรมในโครงการ "${activity.project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── ผลจริงรายสัปดาห์ ────────────────────────────────────────────────────────

/**
 * สลับสถานะช่องสัปดาห์หนึ่งช่อง (ระบาย ↔ ลบ)
 *
 * สิทธิ์ต่างจาก action อื่นในไฟล์นี้โดยตั้งใจ: **P.I.C กรอกผลงานของตัวเองได้แม้ไม่มี budget:write**
 * ไม่งั้นเจ้าของงานต้องวิ่งไปขอ IT กรอกให้ทุกสัปดาห์ ซึ่งไม่มีใครทำจริง แล้วตารางก็จะว่างตลอด
 * (กติกาเต็มอยู่ใน canMarkActual() — pure + มีเทสต์)
 */
export async function toggleActivityWeek(activityId: number, slot: number): Promise<ActionResult & { done?: boolean }> {
  try {
    const op = await requireAuth();
    if (!Number.isInteger(slot) || slot < 0 || slot >= SLOTS_PER_YEAR) {
      return { ok: false, error: "ช่องสัปดาห์ไม่ถูกต้อง" };
    }
    const activity = await prisma.budgetProjectActivity.findUnique({
      where: { id: activityId },
      select: { id: true, name: true, picEmail: true, project: { select: { name: true, docStatus: true, picEmail: true, deletedAt: true } } },
    });
    if (!activity || activity.project.deletedAt) return { ok: false, error: "ไม่พบกิจกรรม" };

    const allowed = canMarkActual({
      docStatus: activity.project.docStatus,
      operatorEmail: op.email,
      activityPicEmail: activity.picEmail,
      projectPicEmail: activity.project.picEmail,
      hasWriteCap: await hasCap("budget:update"),
      hasApproveCap: await hasCap("budget:approve"),
    });
    if (!allowed) {
      return { ok: false, error: isProjectLocked(activity.project.docStatus)
        ? "โครงการนี้อนุมัติแล้ว แก้ผลจริงได้เฉพาะผู้มีสิทธิ์อนุมัติ"
        : "คุณไม่มีสิทธิ์บันทึกผลจริงของกิจกรรมนี้" };
    }

    const existing = await prisma.budgetProjectWeek.findUnique({ where: { activityId_slot: { activityId, slot } }, select: { id: true } });
    if (existing) {
      // deleteMany ไม่ใช่ delete — สองคนกดปลดช่องเดียวกันพร้อมกัน คนที่สองจะเจอ P2025 (record not found)
      // แล้วเด้ง error ดิบของ Prisma เป็นภาษาอังกฤษใส่หน้าจอไทย ทั้งที่ผลลัพธ์ที่ต้องการ (ช่องว่าง) เกิดขึ้นแล้ว
      const { count } = await prisma.budgetProjectWeek.deleteMany({ where: { activityId, slot } });
      if (count > 0) {
        await logAudit({ entity: "budget_project_week", entityId: activityId, action: "delete", byEmail: op.email, summary: `ลบผลจริง ${slotLabel(slot)} ของกิจกรรม "${activity.name}"` });
      }
      revalidatePath("/budget", "layout");
      return { ok: true, done: false };
    }
    await prisma.budgetProjectWeek.create({ data: { activityId, slot, doneByEmail: op.email } });
    await logAudit({ entity: "budget_project_week", entityId: activityId, action: "create", byEmail: op.email, summary: `บันทึกผลจริง ${slotLabel(slot)} ของกิจกรรม "${activity.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true, done: true };
  } catch (e) {
    // สองคนกดช่องเดียวกันพร้อมกัน → unique ชน แปลว่าอีกฝั่งบันทึกไปแล้ว ถือว่าสำเร็จ ไม่ต้องขึ้น error ให้ตกใจ
    if ((e as { code?: string }).code === "P2002") return { ok: true, done: true };
    return { ok: false, error: (e as Error).message };
  }
}

// ─── สถานะเอกสาร / อนุมัติ ───────────────────────────────────────────────────

export async function setProjectDocStatus(projectId: number, next: BudgetDocStatus): Promise<ActionResult> {
  try {
    const op = next === "approved" ? await requireCap("budget:approve") : await requireCap("budget:update");
    const project = await prisma.budgetProject.findUnique({
      where: { id: projectId, deletedAt: null },
      select: {
        name: true, docStatus: true, preparedAt: true, reviewedAt: true, approvedAt: true, status: true,
        closureSummary: true, closureIssues: true, closureNextStep: true,
      },
    });
    if (!project) return { ok: false, error: "ไม่พบโครงการ" };
    // ถอยออกจากสถานะอนุมัติ (ตีกลับ) ก็ต้องมีสิทธิ์อนุมัติ — ไม่งั้น staff ธรรมดาปลดล็อกเอกสารเองได้
    if (isProjectLocked(project.docStatus) && next !== "approved") await requireCap("budget:approve");
    if (!canTransitionTo(project.docStatus, next)) {
      return { ok: false, error: "ข้ามขั้นไม่ได้ — ต้องเดินทีละขั้นตามลำดับเอกสาร" };
    }
    // โครงการที่ status=done คือตัวที่จะถูกนับ KPI Y1 — บังคับกรอกสรุปปิดโครงการครบทั้ง 3 ช่อง
    // ก่อนอนุมัติเอกสารเท่านั้น (โครงการที่ยังไม่เสร็จ/ถูกยกเลิก อนุมัติได้ตามปกติ ไม่บังคับ)
    if (next === "approved" && project.status === "done") {
      if (!project.closureSummary?.trim() || !project.closureIssues?.trim() || !project.closureNextStep?.trim()) {
        return { ok: false, error: "โครงการนี้เสร็จแล้ว ต้องบันทึกสรุปปิดโครงการ+บทเรียนที่ได้ให้ครบก่อนอนุมัติ" };
      }
    }

    await prisma.budgetProject.update({
      where: { id: projectId },
      data: { docStatus: next, ...projectStamp(next, project, new Date(), op.email) },
    });
    await logAudit({ entity: "budget_project", entityId: projectId, action: "update", byEmail: op.email, summary: `เปลี่ยนสถานะเอกสารโครงการ "${project.name}" → ${next}` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** บันทึก/แก้ไขสรุปปิดโครงการ + บทเรียนที่ได้ (PDCA) — เขียนได้เสมอที่ budget:write ไม่ผูกกับ
    isProjectLocked เพราะเป็นข้อมูลปิดงาน ไม่ใช่แผน ต้องแก้ย้อนหลังได้แม้เอกสารอนุมัติไปแล้ว */
export async function closeProject(
  projectId: number,
  input: { summary: string; issues: string; nextStep: string },
): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:update");
    if (!input.summary?.trim() || !input.issues?.trim() || !input.nextStep?.trim()) {
      return { ok: false, error: "กรุณากรอกให้ครบทั้ง 3 ช่อง" };
    }
    const project = await prisma.budgetProject.findUnique({ where: { id: projectId, deletedAt: null }, select: { name: true } });
    if (!project) return { ok: false, error: "ไม่พบโครงการ" };
    await prisma.budgetProject.update({
      where: { id: projectId },
      data: {
        closureSummary: input.summary.trim(), closureIssues: input.issues.trim(), closureNextStep: input.nextStep.trim(),
        closedByEmail: op.email, closedAt: new Date(),
      },
    });
    await logAudit({ entity: "budget_project", entityId: projectId, action: "update", byEmail: op.email, summary: `บันทึกสรุปปิดโครงการ "${project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── ปัญหา & มาตรการแก้ ──────────────────────────────────────────────────────

export async function upsertProjectIssue(input: {
  id?: number;
  projectId: number;
  problem: string;
  countermeasure?: string | null;
  status: BudgetProjectIssueStatus;
  startDate?: string | null;
  targetDate?: string | null;
  responsibleEmail?: string | null;
}): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireCap("budget:update");
    if (!input.problem?.trim()) return { ok: false, error: "กรุณาระบุปัญหา" };
    const project = await loadProjectForEdit(input.projectId);
    // ปัญหา/มาตรการแก้บันทึกได้เสมอ แม้โครงการจะอนุมัติแล้ว — ของจริงปัญหาเกิดหลังอนุมัติแทบทั้งนั้น
    // การล็อกแผนคือล็อก "ขอบเขตและกำหนดเวลา" ไม่ใช่ห้ามรายงานว่ามีอะไรผิดพลาด
    // ไม่มี projectId ในชุดนี้โดยตั้งใจ — กัน reparent ข้ามโครงการ (เหตุผลเดียวกับ upsertProjectActivity)
    const data = {
      problem: input.problem.trim(),
      countermeasure: input.countermeasure?.trim() || null,
      status: input.status,
      startDate: input.startDate ? parseDateInput(input.startDate) : null,
      targetDate: input.targetDate ? parseDateInput(input.targetDate) : null,
      responsibleEmail: input.responsibleEmail?.trim() || null,
    };
    if (input.id) {
      const existing = await prisma.budgetProjectIssue.findUnique({ where: { id: input.id }, select: { projectId: true } });
      if (!existing) return { ok: false, error: "ไม่พบรายการปัญหา" };
      if (existing.projectId !== input.projectId) return { ok: false, error: "รายการนี้ไม่ได้อยู่ในโครงการที่ระบุ" };
      await prisma.budgetProjectIssue.update({ where: { id: input.id }, data });
      await logAudit({ entity: "budget_project_issue", entityId: input.id, action: "update", byEmail: op.email, summary: `แก้ไขปัญหาในโครงการ "${project.name}"` });
      revalidatePath("/budget", "layout");
      return { ok: true, id: input.id };
    }
    const row = await prisma.budgetProjectIssue.create({ data: { ...data, projectId: input.projectId } });
    await logAudit({ entity: "budget_project_issue", entityId: row.id, action: "create", byEmail: op.email, summary: `บันทึกปัญหาในโครงการ "${project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true, id: row.id };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function deleteProjectIssue(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:delete");
    // เดิมไม่โหลดแถวจริงมาดูก่อนเลย (ต่างจาก upsertProjectIssue ที่มี regression test คุมการ
    // เทียบ projectId อยู่แล้ว) — ลบแถวที่ไม่มีอยู่จริงจะโยน Prisma error ดิบใส่ผู้ใช้ และลบปัญหาของ
    // โครงการที่ถูกลบเข้าถังขยะไปแล้วก็ยังทำได้เงียบๆ ทั้งที่ควรผ่านการกู้คืนโครงการก่อน
    // (ปัญหา/มาตรการแก้ไม่ถูกล็อกตามสถานะเอกสารโดยตั้งใจ — เหมือน upsertProjectIssue ด้านบน)
    const existing = await prisma.budgetProjectIssue.findUnique({
      where: { id },
      select: { problem: true, project: { select: { name: true, deletedAt: true } } },
    });
    if (!existing) return { ok: false, error: "ไม่พบรายการปัญหา" };
    if (existing.project.deletedAt) return { ok: false, error: "โครงการนี้ถูกลบไปแล้ว — กู้คืนก่อนจึงจะแก้ไขปัญหาได้" };
    await prisma.budgetProjectIssue.delete({ where: { id } });
    await logAudit({ entity: "budget_project_issue", entityId: id, action: "delete", byEmail: op.email, summary: `ลบปัญหา "${existing.problem}" ในโครงการ "${existing.project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── คำขอแก้ไขโครงการที่อนุมัติแล้ว ─────────────────────────────────────────

export async function requestProjectChange(projectId: number, reason: string): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:create");
    if (!reason?.trim()) return { ok: false, error: "กรุณาระบุเหตุผลที่ต้องแก้ไข" };
    const project = await loadProjectForEdit(projectId);
    if (!isProjectLocked(project.docStatus)) return { ok: false, error: "โครงการนี้ยังไม่ได้อนุมัติ แก้ไขได้โดยตรงอยู่แล้ว" };
    const pending = await prisma.budgetProjectChangeRequest.findFirst({ where: { projectId, status: "pending" }, select: { id: true } });
    if (pending) return { ok: false, error: "มีคำขอแก้ไขที่ยังรอพิจารณาอยู่แล้ว" };

    const row = await prisma.budgetProjectChangeRequest.create({
      data: { projectId, reason: reason.trim(), requestedByEmail: op.email ?? "" },
    });
    await logAudit({ entity: "budget_project_change_request", entityId: row.id, action: "create", byEmail: op.email, summary: `ขอแก้ไขโครงการ "${project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * อนุมัติ/ปฏิเสธคำขอแก้ไข — อนุมัติแล้วจะ **ปลดล็อกโครงการกลับไปสถานะตรวจสอบ** ให้แก้ได้จริง
 * (ถ้าอนุมัติคำขอแล้วเอกสารยังล็อกอยู่ คำขอก็ไม่มีความหมายอะไร)
 */
export async function decideProjectChange(id: number, approve: boolean, note?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:approve");
    const req = await prisma.budgetProjectChangeRequest.findUnique({
      where: { id },
      select: { projectId: true, status: true, project: { select: { name: true, deletedAt: true } } },
    });
    if (!req) return { ok: false, error: "ไม่พบคำขอ" };
    if (req.status !== "pending") return { ok: false, error: "คำขอนี้ถูกพิจารณาไปแล้ว" };
    // โครงการถูกลบเข้าถังขยะไปแล้วระหว่างที่คำขอค้างอยู่ — ห้ามปลดล็อกโครงการที่ไม่มีอยู่แล้ว
    // (พบตอน audit โมดูลงบ 2569-09-07, wayfinder ticket #13 — setProjectDocStatus/closeProject
    // เช็คจุดนี้อยู่แล้ว แต่ decideProjectChange ตกหล่น)
    if (approve && req.project.deletedAt) return { ok: false, error: "โครงการนี้ถูกลบไปแล้ว" };

    await prisma.$transaction(async (tx) => {
      await tx.budgetProjectChangeRequest.update({
        where: { id },
        data: { status: approve ? "approved" : "rejected", decidedByEmail: op.email, decidedAt: new Date(), decisionNote: note?.trim() || null },
      });
      if (approve) await tx.budgetProject.update({ where: { id: req.projectId, deletedAt: null }, data: { docStatus: "reviewing" } });
    });
    await logAudit({ entity: "budget_project_change_request", entityId: id, action: "update", byEmail: op.email, summary: `${approve ? "อนุมัติ" : "ไม่อนุมัติ"}คำขอแก้ไขโครงการ "${req.project.name}"` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── นำเข้าจาก Excel ─────────────────────────────────────────────────────────

/**
 * นำเข้ากิจกรรมจากไฟล์ Excel
 *
 * รับ "แถวดิบ" มาแล้ว **ตรวจซ้ำทั้งหมดที่ฝั่งเซิร์ฟเวอร์เสมอ** ไม่เชื่อผลตรวจจากหน้าเว็บ — พรีวิวที่
 * ผู้ใช้เห็นเป็นแค่ความสะดวก ไม่ใช่ด่านความปลอดภัย (client แก้ payload ก่อนส่งได้)
 *
 * แถวที่ผิดจะถูกข้ามและรายงานกลับไป ไม่ล้มทั้งไฟล์ — คนแก้เฉพาะแถวที่ผิดแล้วนำเข้าใหม่ได้
 */
export async function importProjectActivities(fiscalYearBE: number, rows: RawRow[]): Promise<
  ActionResult & { created?: number; skipped?: { rowNo: number; reason: string }[] }
> {
  try {
    const op = await requireCap("budget:create");
    if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "ไม่มีข้อมูลให้นำเข้า" };
    if (rows.length > 2000) return { ok: false, error: "ไฟล์ใหญ่เกินไป (สูงสุด 2000 แถวต่อครั้ง)" };

    const projects = await prisma.budgetProject.findMany({
      where: { fiscalYearBE, deletedAt: null },
      select: { id: true, name: true, docStatus: true },
    });
    // ดึงกิจกรรมที่มีอยู่แล้วมากันซ้ำ — คนที่แก้ 2 แถวเสียแล้วอัปโหลด "ทั้งไฟล์" ใหม่ ไม่ควรได้ของซ้ำทั้งชุด
    const existingActivities = await prisma.budgetProjectActivity.findMany({
      // เฉพาะโครงการที่ยังไม่ถูกลบ — กิจกรรมของโครงการในถังขยะไม่ควรทำให้แถวที่นำเข้าถูกมองว่าซ้ำ
      where: { project: { fiscalYearBE, deletedAt: null } },
      select: { projectId: true, name: true },
    });
    const parsed = parseImportRows(rows, projects.map((p) => ({ id: p.id, name: p.name })), existingActivities);
    const lockedIds = new Set(projects.filter((p) => isProjectLocked(p.docStatus)).map((p) => p.id));

    const skipped: { rowNo: number; reason: string }[] = [];
    const toCreate: { projectId: number; name: string; detail: string | null; picEmail: string | null; startDate: Date; targetDate: Date }[] = [];

    for (const r of parsed) {
      if (r.error) { skipped.push({ rowNo: r.rowNo, reason: r.error }); continue; }
      // โครงการที่อนุมัติแล้วถูกล็อก — เติมกิจกรรมเข้าไปเงียบ ๆ ผ่าน import ไม่ได้ ต้องปลดล็อกก่อน
      if (lockedIds.has(r.projectId!)) {
        skipped.push({ rowNo: r.rowNo, reason: `โครงการ “${r.projectName}” อนุมัติแล้ว (ล็อก) — ปลดล็อกก่อนจึงนำเข้าได้` });
        continue;
      }
      toCreate.push({
        projectId: r.projectId!, name: r.name, detail: r.detail, picEmail: r.picEmail,
        startDate: parseDateInput(r.startDate!)!, targetDate: parseDateInput(r.targetDate!)!,
      });
    }

    if (toCreate.length === 0) return { ok: false, error: "ไม่มีแถวที่นำเข้าได้", skipped };

    // ต่อท้ายลำดับเดิมของแต่ละโครงการ ไม่ให้ sortOrder ชนกับกิจกรรมที่มีอยู่แล้ว
    // เดิม aggregate ทีละโครงการใน loop (N+1 — ยิ่งไฟล์ import ครอบหลายโครงการยิ่งช้า) รวมเป็น
    // groupBy เดียวหา max(sortOrder) ของทุกโครงการที่เกี่ยวข้องพร้อมกัน
    const projectIds = [...new Set(toCreate.map((r) => r.projectId))];
    const maxOrderRows = await prisma.budgetProjectActivity.groupBy({
      by: ["projectId"],
      where: { projectId: { in: projectIds } },
      _max: { sortOrder: true },
    });
    const maxOrders = new Map<number, number>(projectIds.map((pid) => [pid, 0]));
    for (const r of maxOrderRows) maxOrders.set(r.projectId, r._max.sortOrder ?? 0);
    const data = toCreate.map((r) => {
      const next = (maxOrders.get(r.projectId) ?? 0) + 1;
      maxOrders.set(r.projectId, next);
      return { ...r, sortOrder: next };
    });

    await prisma.budgetProjectActivity.createMany({ data });
    await logAudit({ entity: "budget_project_activity", entityId: 0, action: "create", byEmail: op.email, summary: `นำเข้ากิจกรรมจาก Excel ${data.length} รายการ (ปีงบ ${fiscalYearBE})` });
    revalidatePath("/budget", "layout");
    return { ok: true, created: data.length, skipped };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

// ─── ผูกค่าใช้จ่ายเข้าโครงการ ────────────────────────────────────────────────

export async function setExpenseProject(expenseId: number, projectId: number | null): Promise<ActionResult> {
  try {
    const op = await requireCap("budget:update");
    const expense = await prisma.expense.findUnique({ where: { id: expenseId, deletedAt: null }, select: { title: true, fiscalYearBE: true } });
    if (!expense) return { ok: false, error: "ไม่พบรายการค่าใช้จ่าย" };
    if (projectId != null) {
      const err = await checkExpenseProjectLink(projectId, expense.fiscalYearBE);
      if (err) return { ok: false, error: err };
    }
    await prisma.expense.update({ where: { id: expenseId }, data: { projectId } });
    await logAudit({ entity: "expense", entityId: expenseId, action: "update", byEmail: op.email, summary: projectId ? `ผูกค่าใช้จ่าย "${expense.title}" เข้าโครงการ #${projectId}` : `ปลดค่าใช้จ่าย "${expense.title}" ออกจากโครงการ` });
    revalidatePath("/budget", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
