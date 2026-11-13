"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import type { IdeaStatus, Prisma } from "@prisma/client";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { currentBudgetYearBE } from "@/lib/utils/project-weeks";
import { assessIdeaStatusTransition, assessPublishChange, assessPromoteEligibility } from "./improvement-ideas.pure";

/**
 * กระดานพิจารณาไอเดียปรับปรุงพัฒนาระบบ (T-K) — CRUD ฝั่งแอดมิน มิเรอร์ design-requests.ts
 *
 * ทุก export ในไฟล์นี้เป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้ (ไฟล์ "use server") — ทุกฟังก์ชันต้องมี
 * requireCap("idea:update") ก่อนแตะข้อมูลเสมอ และทุก mutation ต้อง logAudit
 */

type ActionResult = { ok: boolean; error?: string };

const IDEA_INCLUDE = {
  reporter: { select: { id: true, fullName: true } },
  department: { select: { id: true, name: true } },
  supporters: { select: { id: true, employeeId: true, createdAt: true, employee: { select: { fullName: true, department: { select: { name: true } } } } } },
  project: { select: { id: true, name: true } },
} satisfies Prisma.ImprovementIdeaInclude;

function revalidateIdeas(id?: number) {
  revalidatePath("/ideas");
  if (id) revalidatePath(`/ideas/${id}`);
  revalidatePath("/improvement-ideas"); // หน้าคลังสาธารณะอ่านสด (force-dynamic) แต่ revalidate เผื่อไว้
  // /ideas ครอบด้วย unstable_cache (getCachedIdeas ใน improvement-ideas-query.ts) — updateTag คู่กับ
  // revalidatePath เสมอ (ไฟล์นี้เป็น "use server" เรียก updateTag ได้ ต่างจาก Route Handler)
  updateTag(PAGE_CACHE_TAGS.improvementIdeas);
}

export async function getIdea(id: number) {
  await requireCap("idea:update");
  return prisma.improvementIdea.findUnique({ where: { id }, include: IDEA_INCLUDE });
}

/** เปลี่ยนสถานะทั่วไป (new/reviewing/parked/rejected) — ห้ามตั้ง "promoted" ผ่านทางนี้ ต้องใช้
 *  promoteIdeaToProject() เท่านั้น (assessIdeaStatusTransition บังคับไว้แล้ว) */
export async function setIdeaStatus(id: number, target: IdeaStatus, reason?: string | null): Promise<ActionResult> {
  try {
    const op = await requireCap("idea:update");
    const idea = await prisma.improvementIdea.findUnique({ where: { id } });
    if (!idea || idea.deletedAt) return { ok: false, error: "ไม่พบไอเดียนี้" };
    const err = assessIdeaStatusTransition(idea.status, target);
    if (err) return { ok: false, error: err };

    // ปฏิเสธแล้วห้ามเปิดเผยเด็ดขาด (T-E) — เคลียร์ published อัตโนมัติกันหลุดค้างจากตอนที่เผยแพร่ไว้ก่อนถูกปฏิเสธ
    const data: Prisma.ImprovementIdeaUncheckedUpdateInput = { status: target };
    if (target === "rejected") {
      data.rejectedAt = new Date();
      data.rejectionReason = reason?.trim() || null;
      data.published = false;
    }
    await prisma.improvementIdea.update({ where: { id }, data });
    await logAudit({
      entity: "improvement_idea",
      entityId: id,
      entityRef: idea.ideaNo,
      action: "update",
      summary: `เปลี่ยนสถานะไอเดีย "${idea.title}" เป็น "${target}"`,
      byEmail: op.email,
    });
    revalidateIdeas(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เผยแพร่/ซ่อนไอเดียบนหน้าคลังสาธารณะ (T-E) — แยกอิสระจาก status */
export async function toggleIdeaPublished(id: number, next: boolean): Promise<ActionResult> {
  try {
    const op = await requireCap("idea:update");
    const idea = await prisma.improvementIdea.findUnique({ where: { id } });
    if (!idea || idea.deletedAt) return { ok: false, error: "ไม่พบไอเดียนี้" };
    const err = assessPublishChange(idea.status, next);
    if (err) return { ok: false, error: err };
    await prisma.improvementIdea.update({ where: { id }, data: { published: next } });
    await logAudit({
      entity: "improvement_idea",
      entityId: id,
      entityRef: idea.ideaNo,
      action: "update",
      summary: next ? `เผยแพร่ไอเดีย "${idea.title}" บนหน้าคลังสาธารณะ` : `ซ่อนไอเดีย "${idea.title}" จากหน้าคลังสาธารณะ`,
      byEmail: op.email,
    });
    revalidateIdeas(id);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ยกเป็นโครงการ (T-F) — สร้าง BudgetProject draft ทันที + ตั้ง idea.status = promoted ในธุรกรรมเดียว
 * (ห้ามแยก 2 ขั้น — ไม่งั้นเสี่ยง "promoted" ที่ไม่มีโครงการผูกอยู่จริงถ้าขั้นใดขั้นหนึ่งล้มเหลว)
 * ค่าเริ่มต้นตามที่ปักไว้: งบ 0, วันเริ่มวันนี้, วันจบ +90 วัน — ไปแก้รายละเอียดต่อที่ /budget/projects เอง
 */
export async function promoteIdeaToProject(id: number): Promise<ActionResult & { projectId?: number }> {
  try {
    const op = await requireCap("idea:update");
    const idea = await prisma.improvementIdea.findUnique({ where: { id }, select: { id: true, status: true, deletedAt: true, title: true, description: true, departmentId: true, ideaNo: true, project: { select: { id: true } } } });
    if (!idea || idea.deletedAt) return { ok: false, error: "ไม่พบไอเดียนี้" };
    if (idea.project) return { ok: false, error: "ไอเดียนี้ถูกยกเป็นโครงการไปแล้ว" };
    const err = assessPromoteEligibility(idea.status);
    if (err) return { ok: false, error: err };

    const start = new Date();
    const end = new Date(start.getTime() + 90 * 24 * 60 * 60 * 1000);

    const projectId = await prisma.$transaction(async (tx) => {
      const project = await tx.budgetProject.create({
        data: {
          name: idea.title,
          note: idea.description,
          departmentId: idea.departmentId,
          budget: 0,
          startDate: start,
          endDate: end,
          // โมดูลงบยึดปีปฏิทิน (ไม่ใช่ปีงบ ต.ค.) — ใช้ currentFiscalYearBE แล้วไอเดียที่ยกช่วง ต.ค.–ธ.ค. ไปโผล่ปีหน้า
          fiscalYearBE: currentBudgetYearBE(start),
          ideaId: idea.id,
        },
      });
      await tx.improvementIdea.update({ where: { id }, data: { status: "promoted", promotedAt: new Date() } });
      return project.id;
    });

    await logAudit({
      entity: "improvement_idea",
      entityId: id,
      entityRef: idea.ideaNo,
      action: "update",
      summary: `ยกไอเดีย "${idea.title}" เป็นโครงการ #${projectId}`,
      byEmail: op.email,
    });
    revalidateIdeas(id);
    revalidatePath("/budget", "layout");
    return { ok: true, projectId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteIdea(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("idea:delete");
    const idea = await prisma.improvementIdea.findUnique({ where: { id } });
    if (!idea || idea.deletedAt) return { ok: false, error: "ไม่พบไอเดียนี้" };
    await prisma.improvementIdea.update({ where: { id }, data: { deletedAt: new Date(), published: false } });
    await logAudit({
      entity: "improvement_idea",
      entityId: id,
      entityRef: idea.ideaNo,
      action: "delete",
      summary: `ลบไอเดีย "${idea.title}" (ย้ายเข้าถังขยะ)`,
      byEmail: op.email,
    });
    revalidateIdeas(id);
    revalidatePath("/settings/trash");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
