"use server";

import { revalidatePath } from "next/cache";
import type { LeaveType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap, type Operator } from "./_session";
import { getSignedUrls } from "@/lib/media";
import { writeAppSettings } from "@/lib/app-settings-write";
import { logAudit } from "./audit";
import { MIN_SKILLS, LEAVE_QUOTAS } from "@/lib/performance/constants";
import { isReadableAccent } from "@/lib/performance/clip-tone";
import { LEAVE_QUOTA_KEY } from "@/lib/performance/leave-quota-config";
import type { BoardEmployee, BoardLeaveEntry, BoardSkill } from "@/components/performance/types";
import type { RatingRow } from "@/lib/performance/ratings";
import { isDeclinedRequest } from "@/lib/request-declined";

type ActionResult = { ok: boolean; error?: string };

const PATH = "/performance";

// กันแก้คะแนน/ลบวันลาของตัวเอง — performance:write มอบให้ role staff ได้ (ไม่ใช่แค่ admin)
// ถ้าคนที่ถือสิทธิ์นี้บังเอิญเป็นคนในบอร์ดเอง จะปรับทักษะ/ลบวันลาไม่แจ้งล่วงหน้าของตัวเองเพื่อดันคะแนนได้
// โดยไม่มีใครรู้ (บอร์ดนี้ทุกคนในทีมเห็นกัน) — admin ยกเว้นเพราะจัดการสิทธิ์ทั้งระบบอยู่แล้ว
async function assertNotEditingSelf(op: Operator, employeeId: number) {
  if (op.isSystemAdmin || !op.email) return;
  const self = await prisma.appUser.findUnique({ where: { email: op.email }, select: { employeeId: true } });
  if (self?.employeeId === employeeId) throw new Error("แก้ไขคะแนน/วันลาของตัวเองไม่ได้ — ให้แอดมินหรือเพื่อนร่วมทีมคนอื่นเป็นคนบันทึกแทน");
}

function friendlyDbError(e: unknown, dupMessage: string): string {
  if ((e as { code?: string }).code === "P2002") return dupMessage;
  return (e as Error).message;
}

// ── อ่านข้อมูลบอร์ด ──
// Roster = บัญชีผู้ใช้งานจริง (แท็บ "ผู้ใช้งาน" ใน Settings) ที่ผูกกับพนักงาน — ไม่ใช้รหัสแผนกเดา
export async function listBoardData(year: number): Promise<{ employees: BoardEmployee[]; skills: BoardSkill[] }> {
  await requireCap("performance:view");

  const [userRows, skillRows] = await Promise.all([
    prisma.appUser.findMany({
      where: { isActive: true, employeeId: { not: null } },
      include: {
        employee: {
          include: {
            department: { select: { name: true } },
            skillLevels: { select: { skillId: true, level: true } },
            leaveEntries: {
              where: { date: { gte: new Date(`${year}-01-01`), lt: new Date(`${year + 1}-01-01`) } },
              orderBy: { date: "desc" },
            },
          },
        },
      },
      orderBy: [{ fullName: "asc" }],
    }),
    prisma.performanceSkill.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
  ]);

  const rows = userRows.filter((u): u is typeof u & { employee: NonNullable<(typeof u)["employee"]> } => !!u.employee);
  const paths = rows.flatMap((u) => [u.employee.photoPath, u.photoPath, u.employee.clipPath, u.employee.clipPosterPath]).filter((p): p is string => !!p);
  const [signed, ratings] = await Promise.all([getSignedUrls(paths), loadRatings(rows.map((u) => u.email), year)]);

  const employees: BoardEmployee[] = rows.map((u) => {
    const photoPath = u.employee.photoPath ?? u.photoPath;
    return {
      id: u.employee.id,
      fullName: u.employee.fullName || u.fullName || u.email,
      jobTitle: u.employee.jobTitle ?? u.jobTitle,
      departmentName: u.employee.department?.name ?? null,
      photoUrl: photoPath ? signed[photoPath] ?? null : null,
      clipUrl: u.employee.clipPath ? signed[u.employee.clipPath] ?? null : null,
      clipPosterUrl: u.employee.clipPosterPath ? signed[u.employee.clipPosterPath] ?? null : null,
      clipAccent: u.employee.clipPath ? u.employee.clipAccent : null,
      accentColor: u.employee.accentColor,
      skillLevels: Object.fromEntries(u.employee.skillLevels.map((s) => [s.skillId, s.level])),
      leaveEntries: u.employee.leaveEntries.map((l) => ({
        id: l.id,
        type: l.type,
        date: l.date.toISOString().slice(0, 10),
        days: l.days,
        note: l.note,
        planned: l.planned,
      })),
      ratings: ratings.rowsByEmail.get(u.email.toLowerCase()) ?? [],
      ratableClosedCount: ratings.closedByEmail.get(u.email.toLowerCase()) ?? 0,
    };
  });

  const skills: BoardSkill[] = skillRows.map((s) => ({ id: s.id, key: s.key, label: s.label, sortOrder: s.sortOrder }));

  return { employees, skills };
}

// ── คะแนนจากผู้แจ้ง (แสดงอย่างเดียว — ดู src/lib/performance/ratings.ts) ──
// ผู้รับผิดชอบอ้าง AppUser.email (ไม่ใช่ Employee.email) · เทียบแบบตัวพิมพ์เล็กเพราะ assignedToEmail ไม่ได้ normalize ทุกทาง
// ปีนับตามเวลาไทย: ratedAt ใช้ตัดคะแนน, closedAt/deliveredAt ใช้นับตัวหาร
// คำร้องในช่องที่ปิดการให้คะแนน (RequestStream.collectRating=false) และใบที่ "ไม่รับดำเนินการ" ให้คะแนนไม่ได้ จึงไม่อยู่ในตัวหาร
async function loadRatings(emails: string[], year: number) {
  const roster = new Set(emails.map((e) => e.toLowerCase()));
  const range = { gte: new Date(`${year}-01-01T00:00:00+07:00`), lt: new Date(`${year + 1}-01-01T00:00:00+07:00`) };
  const assigned = { not: null } as const;

  const [ratedRequests, ratedDesigns, closedRequests, deliveredDesigns] = await Promise.all([
    prisma.repairRequest.findMany({
      where: { deletedAt: null, rating: { not: null }, ratedAt: range, assignedToEmail: assigned },
      select: { id: true, requestNo: true, description: true, rating: true, ratingComment: true, ratedAt: true, assignedToEmail: true, stream: { select: { code: true, name: true } } },
      orderBy: { ratedAt: "desc" },
    }),
    prisma.designRequest.findMany({
      where: { deletedAt: null, rating: { not: null }, ratedAt: range, assignedToEmail: assigned },
      select: { id: true, requestNo: true, title: true, rating: true, ratingComment: true, ratedAt: true, assignedToEmail: true },
      orderBy: { ratedAt: "desc" },
    }),
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: "closed", closedAt: range, assignedToEmail: assigned, stream: { collectRating: true } },
      select: { assignedToEmail: true, resolutionNote: true },
    }),
    prisma.designRequest.findMany({
      where: { deletedAt: null, status: "delivered", deliveredAt: range, assignedToEmail: assigned },
      select: { assignedToEmail: true },
    }),
  ]);

  const rowsByEmail = new Map<string, RatingRow[]>();
  const push = (email: string | null, row: RatingRow) => {
    const key = email?.toLowerCase();
    if (!key || !roster.has(key)) return;
    rowsByEmail.set(key, [...(rowsByEmail.get(key) ?? []), row]);
  };
  for (const r of ratedRequests) {
    push(r.assignedToEmail, {
      kind: "request", id: r.id, requestNo: r.requestNo, topic: r.description.slice(0, 120),
      channelKey: r.stream?.code ?? "it_support", channelLabel: r.stream?.name ?? "IT Support",
      rating: r.rating!, comment: r.ratingComment, ratedAt: r.ratedAt!.toISOString(),
    });
  }
  for (const r of ratedDesigns) {
    push(r.assignedToEmail, {
      kind: "design", id: r.id, requestNo: r.requestNo, topic: r.title, channelKey: "design", channelLabel: "งานกราฟิก",
      rating: r.rating!, comment: r.ratingComment, ratedAt: r.ratedAt!.toISOString(),
    });
  }
  for (const list of rowsByEmail.values()) list.sort((a, b) => b.ratedAt.localeCompare(a.ratedAt));

  const closedByEmail = new Map<string, number>();
  const bump = (email: string | null) => {
    const key = email?.toLowerCase();
    if (key && roster.has(key)) closedByEmail.set(key, (closedByEmail.get(key) ?? 0) + 1);
  };
  for (const r of closedRequests) if (!isDeclinedRequest({ status: "closed", resolutionNote: r.resolutionNote })) bump(r.assignedToEmail);
  for (const r of deliveredDesigns) bump(r.assignedToEmail);

  return { rowsByEmail, closedByEmail };
}

// ── ทักษะ (global) ──
export async function addSkill(label: string): Promise<ActionResult & { skill?: BoardSkill }> {
  try {
    const op = await requireCap("performance:create");
    const trimmed = label.trim();
    if (!trimmed) return { ok: false, error: "ต้องระบุชื่อทักษะ" };
    const dup = await prisma.performanceSkill.findFirst({ where: { deletedAt: null, label: { equals: trimmed, mode: "insensitive" } } });
    if (dup) return { ok: false, error: `มีทักษะ "${dup.label}" อยู่แล้ว` };
    const key = trimmed.toLowerCase().replace(/[^a-z0-9ก-๙]+/gi, "-").slice(0, 40) || `skill-${Date.now()}`;
    const maxSort = await prisma.performanceSkill.aggregate({ _max: { sortOrder: true } });
    const row = await prisma.performanceSkill.create({
      data: { key, label: trimmed, sortOrder: (maxSort._max.sortOrder ?? 0) + 1 },
    });
    await logAudit({ entity: "performance_skill", entityId: row.id, action: "create", byEmail: op.email, summary: `เพิ่มทักษะ "${trimmed}"` });
    revalidatePath(PATH);
    return { ok: true, skill: { id: row.id, key: row.key, label: row.label, sortOrder: row.sortOrder } };
  } catch (e) {
    return { ok: false, error: friendlyDbError(e, "มีทักษะชื่อนี้อยู่แล้ว") };
  }
}

export async function renameSkill(input: { skillId: number; label: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("performance:update");
    const trimmed = input.label.trim();
    if (!trimmed) return { ok: false, error: "ต้องระบุชื่อทักษะ" };
    const dup = await prisma.performanceSkill.findFirst({
      where: { deletedAt: null, id: { not: input.skillId }, label: { equals: trimmed, mode: "insensitive" } },
    });
    if (dup) return { ok: false, error: `มีทักษะ "${dup.label}" อยู่แล้ว` };
    await prisma.performanceSkill.update({ where: { id: input.skillId }, data: { label: trimmed } });
    await logAudit({ entity: "performance_skill", entityId: input.skillId, action: "update", byEmail: op.email, summary: `เปลี่ยนชื่อทักษะเป็น "${trimmed}"` });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: friendlyDbError(e, "มีทักษะชื่อนี้อยู่แล้ว") };
  }
}

export async function deleteSkill(skillId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("performance:delete");
    const count = await prisma.performanceSkill.count({ where: { deletedAt: null } });
    if (count <= MIN_SKILLS) return { ok: false, error: `ต้องมีทักษะอย่างน้อย ${MIN_SKILLS} รายการ` };
    const skill = await prisma.performanceSkill.update({ where: { id: skillId }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "performance_skill", entityId: skillId, action: "delete", byEmail: op.email, summary: `ลบทักษะ "${skill.label}"` });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setSkillLevel(input: { employeeId: number; skillId: number; level: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("performance:update");
    await assertNotEditingSelf(op, input.employeeId);
    const level = Math.max(0, Math.min(5, Math.round(input.level)));
    await prisma.employeeSkillLevel.upsert({
      where: { employeeId_skillId: { employeeId: input.employeeId, skillId: input.skillId } },
      create: { employeeId: input.employeeId, skillId: input.skillId, level },
      update: { level },
    });
    await logAudit({ entity: "employee_skill_level", entityId: input.employeeId, action: "update", byEmail: op.email, summary: `ปรับระดับทักษะ #${input.skillId} เป็น ${level} (พนักงาน #${input.employeeId})` });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ── สีประจำตัว ──
/** color = #rrggbb จากวงล้อสี (ต้องอ่านออกบนพื้นดำ) · null = กลับไปใช้สีอัตโนมัติจากคลิป */
export async function setEmployeeAccent(input: { employeeId: number; color: string | null }): Promise<ActionResult> {
  try {
    const op = await requireCap("performance:update");
    const color = input.color?.toLowerCase() ?? null;
    if (color !== null && !isReadableAccent(color)) return { ok: false, error: "สีนี้มืดเกินไป ตัวหนังสือจะอ่านไม่ออกบนพื้นดำ" };
    const emp = await prisma.employee.update({ where: { id: input.employeeId }, data: { accentColor: color }, select: { fullName: true } });
    await logAudit({ entity: "employee", entityId: input.employeeId, entityRef: emp.fullName, action: "update", byEmail: op.email, summary: color ? `ตั้งสีประจำตัวเป็น ${color}` : "ตั้งสีประจำตัวเป็นอัตโนมัติจากคลิป" });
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
    const op = await requireCap("performance:create");
    await assertNotEditingSelf(op, input.employeeId);
    if (!input.date || !(input.days > 0)) return { ok: false, error: "ข้อมูลไม่ครบ" };
    if (input.days > 365) return { ok: false, error: "จำนวนวันลาต่อรายการต้องไม่เกิน 365 วัน" };
    const row = await prisma.leaveEntry.create({
      data: {
        employeeId: input.employeeId,
        type: input.type,
        date: new Date(input.date),
        days: Math.round(input.days),
        note: input.note?.trim().slice(0, 200) || null,
        planned: input.planned,
      },
    });
    await logAudit({ entity: "leave_entry", entityId: row.id, action: "create", byEmail: op.email, summary: `บันทึกวันลา ${row.type} ${row.days} วัน (พนักงาน #${input.employeeId})` });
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
    const op = await requireCap("performance:delete");
    const entry = await prisma.leaveEntry.findUnique({ where: { id }, select: { employeeId: true, type: true, days: true } });
    if (!entry) return { ok: false, error: "ไม่พบรายการ" };
    await assertNotEditingSelf(op, entry.employeeId);
    await prisma.leaveEntry.delete({ where: { id } });
    await logAudit({ entity: "leave_entry", entityId: id, action: "delete", byEmail: op.email, summary: `ลบวันลา ${entry.type} ${entry.days} วัน (พนักงาน #${entry.employeeId})` });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** บันทึกโควตาวันลา (map: LeaveType → จำนวนวัน as string) ที่ Settings > ระบบ ค่าว่าง/≤0 = ตัดออก (ใช้ default) */
export async function saveLeaveQuotaConfig(map: Record<string, string>): Promise<ActionResult> {
  try {
    const admin = await requireAdmin();
    const clean: Record<string, number> = {};
    for (const [type, raw] of Object.entries(map)) {
      if (!(type in LEAVE_QUOTAS)) continue;
      const n = Math.floor(Number(raw));
      if (Number.isFinite(n) && n > 0 && n <= 365) clean[type] = n;
    }
    await writeAppSettings({ [LEAVE_QUOTA_KEY]: JSON.stringify(clean) });
    const list = Object.entries(clean).map(([type, days]) => `${type}=${days} วัน`).join(", ");
    await logAudit({ entity: "app_setting", entityRef: LEAVE_QUOTA_KEY, action: "update", byEmail: admin.email, summary: list ? `ตั้งโควตาวันลา: ${list}` : "ล้างค่าตั้งโควตาวันลาทั้งหมด (กลับไปใช้ค่าเริ่มต้น)" });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
