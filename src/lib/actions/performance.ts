"use server";

import { revalidatePath } from "next/cache";
import type { LeaveType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap, requireStaff } from "./_session";
import { getSignedUrls } from "@/lib/media";
import { IT_DEPARTMENT_CODES, MIN_SKILLS } from "@/lib/performance/constants";
import type { BoardEmployee, BoardLeaveEntry, BoardSkill } from "@/components/performance/types";

type ActionResult = { ok: boolean; error?: string };

const PATH = "/performance";

// ── อ่านข้อมูลบอร์ด ──
export async function listBoardData(year: number): Promise<{ employees: BoardEmployee[]; skills: BoardSkill[] }> {
  await requireStaff();

  const [employeeRows, skillRows] = await Promise.all([
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true, department: { code: { in: IT_DEPARTMENT_CODES } } },
      include: {
        department: { select: { name: true } },
        skillLevels: { select: { skillId: true, level: true } },
        leaveEntries: {
          where: { date: { gte: new Date(`${year}-01-01`), lt: new Date(`${year + 1}-01-01`) } },
          orderBy: { date: "desc" },
        },
      },
      orderBy: { fullName: "asc" },
    }),
    prisma.performanceSkill.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
  ]);

  const paths = employeeRows.flatMap((e) => [e.photoPath, e.clipPath]).filter((p): p is string => !!p);
  const signed = await getSignedUrls(paths);

  const employees: BoardEmployee[] = employeeRows.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    jobTitle: e.jobTitle,
    departmentName: e.department?.name ?? null,
    photoUrl: e.photoPath ? signed[e.photoPath] ?? null : null,
    clipUrl: e.clipPath ? signed[e.clipPath] ?? null : null,
    skillLevels: Object.fromEntries(e.skillLevels.map((s) => [s.skillId, s.level])),
    leaveEntries: e.leaveEntries.map((l) => ({
      id: l.id,
      type: l.type,
      date: l.date.toISOString().slice(0, 10),
      days: l.days,
      note: l.note,
      planned: l.planned,
    })),
  }));

  const skills: BoardSkill[] = skillRows.map((s) => ({ id: s.id, key: s.key, label: s.label, sortOrder: s.sortOrder }));

  return { employees, skills };
}

// ── ทักษะ (global) ──
export async function addSkill(label: string): Promise<ActionResult & { skill?: BoardSkill }> {
  try {
    await requireCap("performance:write");
    const trimmed = label.trim();
    if (!trimmed) return { ok: false, error: "ต้องระบุชื่อทักษะ" };
    const key = trimmed.toLowerCase().replace(/[^a-z0-9ก-๙]+/gi, "-").slice(0, 40) || `skill-${Date.now()}`;
    const maxSort = await prisma.performanceSkill.aggregate({ _max: { sortOrder: true } });
    const row = await prisma.performanceSkill.create({
      data: { key, label: trimmed, sortOrder: (maxSort._max.sortOrder ?? 0) + 1 },
    });
    revalidatePath(PATH);
    return { ok: true, skill: { id: row.id, key: row.key, label: row.label, sortOrder: row.sortOrder } };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function renameSkill(input: { skillId: number; label: string }): Promise<ActionResult> {
  try {
    await requireCap("performance:write");
    const trimmed = input.label.trim();
    if (!trimmed) return { ok: false, error: "ต้องระบุชื่อทักษะ" };
    await prisma.performanceSkill.update({ where: { id: input.skillId }, data: { label: trimmed } });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteSkill(skillId: number): Promise<ActionResult> {
  try {
    await requireCap("performance:write");
    const count = await prisma.performanceSkill.count({ where: { deletedAt: null } });
    if (count <= MIN_SKILLS) return { ok: false, error: `ต้องมีทักษะอย่างน้อย ${MIN_SKILLS} รายการ` };
    await prisma.performanceSkill.update({ where: { id: skillId }, data: { deletedAt: new Date() } });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setSkillLevel(input: { employeeId: number; skillId: number; level: number }): Promise<ActionResult> {
  try {
    await requireCap("performance:write");
    const level = Math.max(0, Math.min(5, Math.round(input.level)));
    await prisma.employeeSkillLevel.upsert({
      where: { employeeId_skillId: { employeeId: input.employeeId, skillId: input.skillId } },
      create: { employeeId: input.employeeId, skillId: input.skillId, level },
      update: { level },
    });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ── วันลา ──
export async function addLeaveEntry(input: {
  employeeId: number;
  type: LeaveType;
  date: string;
  days: number;
  note?: string;
  planned: boolean;
}): Promise<ActionResult & { entry?: BoardLeaveEntry }> {
  try {
    await requireCap("performance:write");
    if (!input.date || !(input.days > 0)) return { ok: false, error: "ข้อมูลไม่ครบ" };
    const row = await prisma.leaveEntry.create({
      data: {
        employeeId: input.employeeId,
        type: input.type,
        date: new Date(input.date),
        days: Math.round(input.days),
        note: input.note?.trim() || null,
        planned: input.planned,
      },
    });
    revalidatePath(PATH);
    return {
      ok: true,
      entry: { id: row.id, type: row.type, date: row.date.toISOString().slice(0, 10), days: row.days, note: row.note, planned: row.planned },
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteLeaveEntry(id: number): Promise<ActionResult> {
  try {
    await requireCap("performance:write");
    await prisma.leaveEntry.delete({ where: { id } });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
