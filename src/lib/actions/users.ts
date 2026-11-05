"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireCap, requireAdmin, getOperator } from "./_session";
import { logAudit } from "./audit";
import { assertAdminRemains, assertNotProtectedUser, applyUserRoles, systemRoleId } from "@/lib/roles";

type ActionResult = { ok: boolean; error?: string };

/** รวมชื่อจริง+นามสกุล → fullName (sync ไว้เพื่อ backward-compat) */
function combineName(first?: string | null, last?: string | null): string | null {
  const n = [first?.trim(), last?.trim()].filter(Boolean).join(" ");
  return n || null;
}

export async function listUsers() {
  await requireCap("users:manage");
  return prisma.appUser.findMany({ orderBy: [{ email: "asc" }] });
}

/** ผูก AppUser กับ Employee (จับคู่อีเมลก่อน สร้างใหม่ถ้าไม่มี) + sync ข้อมูล → คืน employeeId
 *  ทำให้ user ถือ/โอนอุปกรณ์ได้ผ่านระบบ Employee เดิม */
async function ensureEmployeeLink(appUserId: number, d: { email: string; fullName: string | null; phone: string | null; jobTitle: string | null }): Promise<void> {
  const cur = await prisma.appUser.findUnique({ where: { id: appUserId }, select: { employeeId: true } });
  if (cur?.employeeId) {
    await prisma.employee.update({ where: { id: cur.employeeId }, data: { fullName: d.fullName ?? d.email, phone: d.phone, jobTitle: d.jobTitle, deletedAt: null, isActive: true } }).catch(() => {});
    await ensureEmployeeCode(cur.employeeId);
    return;
  }
  let emp = d.email ? await prisma.employee.findUnique({ where: { email: d.email } }) : null;
  if (!emp) {
    emp = await prisma.employee.create({ data: { fullName: d.fullName ?? d.email, email: d.email, phone: d.phone, jobTitle: d.jobTitle } });
  } else if (emp.deletedAt) {
    await prisma.employee.update({ where: { id: emp.id }, data: { deletedAt: null, isActive: true } });
  }
  await prisma.appUser.update({ where: { id: appUserId }, data: { employeeId: emp.id } });
  await ensureEmployeeCode(emp.id);
}

/** ออกรหัสพนักงานอัตโนมัติ (EMP-#####) ให้ employee ที่ยังไม่มีรหัส — แก้ทีหลังได้ในแท็บพนักงาน */
async function ensureEmployeeCode(employeeId: number): Promise<boolean> {
  const e = await prisma.employee.findUnique({ where: { id: employeeId }, select: { employeeCode: true } });
  if (!e || e.employeeCode) return false; // ไม่มี employee หรือมีรหัสอยู่แล้ว → ไม่ได้ออกใหม่
  const base = `EMP-${String(employeeId).padStart(5, "0")}`;
  // ถ้ารหัสชนซ้ำ ลองต่อท้าย -A/-B (กันชนจริงๆ) — คืน true เฉพาะที่ออกรหัสสำเร็จ
  for (const code of [base, `${base}-A`, `${base}-B`]) {
    try {
      await prisma.employee.update({ where: { id: employeeId }, data: { employeeCode: code } });
      return true;
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") continue; // รหัสนี้ถูกใช้แล้ว ลองถัดไป
      return false;
    }
  }
  return false;
}

/** Backfill: ผูก AppUser ทุกคนกับ Employee + ออกรหัสพนักงานให้ทุกคนที่ยังไม่มี
 *  ทำให้ผู้ใช้เว็บทุกคนโผล่ในแท็บพนักงาน และมีรหัสแสดงบนการ์ด */
export async function backfillUserEmployees(): Promise<ActionResult & { linked?: number; coded?: number }> {
  try {
    const op = await requireCap("users:manage");
    const users = await prisma.appUser.findMany({ select: { id: true, email: true, fullName: true, phone: true, jobTitle: true, photoPath: true } });
    let linked = 0;
    for (const u of users) {
      const before = await prisma.appUser.findUnique({ where: { id: u.id }, select: { employeeId: true } });
      await ensureEmployeeLink(u.id, { email: u.email, fullName: u.fullName, phone: u.phone, jobTitle: u.jobTitle });
      if (!before?.employeeId) linked++;
      // ซิงก์รูประหว่างผู้ใช้↔พนักงานที่ผูกกัน (เติมฝั่งที่ยังไม่มีรูป)
      const link = await prisma.appUser.findUnique({ where: { id: u.id }, select: { employeeId: true } });
      if (link?.employeeId) {
        const emp = await prisma.employee.findUnique({ where: { id: link.employeeId }, select: { photoPath: true } });
        if (u.photoPath && !emp?.photoPath) await prisma.employee.update({ where: { id: link.employeeId }, data: { photoPath: u.photoPath } }).catch(() => {});
        else if (!u.photoPath && emp?.photoPath) await prisma.appUser.update({ where: { id: u.id }, data: { photoPath: emp.photoPath } }).catch(() => {});
      }
    }
    // ออกรหัสให้พนักงานที่เหลือ (รวมพนักงานที่ไม่ได้ผูกกับ user) ที่ยังไม่มีรหัส — นับเฉพาะที่ออกสำเร็จจริง
    const noCode = await prisma.employee.findMany({ where: { employeeCode: null, deletedAt: null }, select: { id: true } });
    let coded = 0;
    for (const e of noCode) { if (await ensureEmployeeCode(e.id)) coded++; }
    await logAudit({ entity: "user", action: "update", byEmail: op.email, summary: `Backfill ผูกผู้ใช้↔พนักงาน + ออกรหัส (${linked} รายใหม่, ${coded} รหัส)` });
    revalidatePath("/settings");
    return { ok: true, linked, coded };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ให้สิทธิ์ผู้ใช้จากพนักงานที่มีอยู่ — สร้าง AppUser ผูกกับพนักงาน + สืบทอดรูป/ชื่อ/ตำแหน่ง */
export async function grantUserFromEmployee(input: { employeeId: number; password: string; roleIds: number[] }): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireAdmin();
    const emp = await prisma.employee.findUnique({ where: { id: input.employeeId } });
    if (!emp) return { ok: false, error: "ไม่พบพนักงาน" };
    const email = emp.email?.trim().toLowerCase();
    if (!email) return { ok: false, error: "พนักงานคนนี้ยังไม่มีอีเมล — เพิ่มอีเมลก่อนจึงจะให้สิทธิ์ได้" };
    if (!input.password || input.password.length < 8) return { ok: false, error: "รหัสผ่านต้อง ≥ 8 ตัว" };
    // upsert ด้านล่างทับบัญชีเดิมที่อีเมลซ้ำ (รวมบทบาท) — ห้ามใช้เป็นทางอ้อมแตะ Super admin
    await assertNotProtectedUser(prisma, { email }, op.email);
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.createUser({ email, password: input.password, email_confirm: true });
    if (error && !/already been registered/i.test(error.message)) return { ok: false, error: error.message };
    const parts = emp.fullName.trim().split(/\s+/);
    const firstName = parts[0] ?? null;
    const lastName = parts.slice(1).join(" ") || null;
    const row = await prisma.appUser.upsert({
      where: { email },
      create: { email, firstName, lastName, jobTitle: emp.jobTitle, phone: emp.phone, fullName: emp.fullName, photoPath: emp.photoPath, employeeId: emp.id },
      update: { isActive: true, employeeId: emp.id, ...(emp.photoPath ? { photoPath: emp.photoPath } : {}) },
    });
    await applyUserRoles(prisma, row.id, input.roleIds.length ? input.roleIds : [await systemRoleId(prisma, "staff")]);
    await logAudit({ entity: "user", entityRef: email, action: "create", byEmail: op.email, summary: "ให้สิทธิ์ผู้ใช้จากพนักงาน" });
    revalidatePath("/settings");
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** สร้างผู้ใช้ใหม่ (Supabase auth + AppUser) */
export async function createUser(input: { email: string; password: string; firstName?: string; lastName?: string; jobTitle?: string; phone?: string; roleIds: number[]; team?: string; level?: string }): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireAdmin();
    const email = input.email.trim().toLowerCase();
    if (!email || !input.password || input.password.length < 8) return { ok: false, error: "อีเมล/รหัสผ่านไม่ถูกต้อง (รหัส ≥ 8 ตัว)" };
    await assertNotProtectedUser(prisma, { email }, op.email);
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.createUser({ email, password: input.password, email_confirm: true });
    if (error && !/already been registered/i.test(error.message)) return { ok: false, error: error.message };
    const firstName = input.firstName?.trim() || null;
    const lastName = input.lastName?.trim() || null;
    const jobTitle = input.jobTitle?.trim() || null;
    const phone = input.phone?.trim() || null;
    const fullName = combineName(firstName, lastName);
    const team = input.team?.trim() || null;
    const level = input.level?.trim() || null;
    const row = await prisma.appUser.upsert({
      where: { email },
      create: { email, firstName, lastName, jobTitle, phone, fullName, team, level },
      update: { firstName, lastName, jobTitle, phone, fullName, isActive: true, team, level },
    });
    await applyUserRoles(prisma, row.id, input.roleIds.length ? input.roleIds : [await systemRoleId(prisma, "staff")]);
    await ensureEmployeeLink(row.id, { email, fullName, phone, jobTitle });
    await logAudit({ entity: "user", entityRef: email, action: "create", byEmail: op.email, summary: "เพิ่มผู้ใช้" });
    revalidatePath("/settings");
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้ไขข้อมูลผู้ใช้ (ชื่อ-สกุล/ตำแหน่ง/สิทธิ์/รหัสพนักงาน) */
export async function updateUser(input: { id: number; firstName?: string; lastName?: string; jobTitle?: string; phone?: string; roleIds?: number[]; employeeCode?: string; team?: string; level?: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("users:manage");
    const firstName = input.firstName?.trim() || null;
    const lastName = input.lastName?.trim() || null;
    if (input.roleIds && !op.isSystemAdmin) return { ok: false, error: "เฉพาะผู้ดูแลระบบเท่านั้นที่กำหนดบทบาทได้" };
    await assertNotProtectedUser(prisma, { id: input.id }, op.email);
    const u = await prisma.appUser.update({
      where: { id: input.id },
      data: {
        firstName, lastName,
        jobTitle: input.jobTitle?.trim() || null,
        phone: input.phone?.trim() || null,
        fullName: combineName(firstName, lastName),
        ...(input.team !== undefined ? { team: input.team.trim() || null } : {}),
        ...(input.level !== undefined ? { level: input.level.trim() || null } : {}),
      },
    });
    if (input.roleIds) await applyUserRoles(prisma, u.id, input.roleIds);
    await ensureEmployeeLink(u.id, { email: u.email, fullName: u.fullName, phone: u.phone, jobTitle: u.jobTitle });
    // แก้รหัสพนักงานจากฝั่งผู้ใช้ → เขียนลง Employee ที่ผูกกัน
    if (input.employeeCode !== undefined) {
      const link = await prisma.appUser.findUnique({ where: { id: input.id }, select: { employeeId: true } });
      if (link?.employeeId) await prisma.employee.update({ where: { id: link.employeeId }, data: { employeeCode: input.employeeCode.trim() || null } }).catch(() => {});
    }
    await logAudit({ entity: "user", entityRef: u.email, action: "update", byEmail: op.email, summary: "แก้ไขข้อมูลผู้ใช้" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** คนที่มีแค่ users:manage (ไม่ใช่แอดมิน) ห้ามแตะบัญชีที่มีบทบาทผู้ดูแลระบบ — เดิมรีเซ็ตรหัสผ่านของแอดมิน
 *  แล้วล็อกอินแทนได้ (ยกระดับสิทธิ์ตัวเองเป็นแอดมิน) · หาเป้าหมายด้วย id หรือ email อย่างใดอย่างหนึ่ง */
async function assertMayManageUser(op: { isSystemAdmin: boolean }, target: { id?: number; email?: string }): Promise<void> {
  if (op.isSystemAdmin) return;
  const u = await prisma.appUser.findFirst({
    where: target.id != null ? { id: target.id } : { email: { equals: target.email ?? "", mode: "insensitive" } },
    select: { roleAssignments: { select: { role: { select: { isSystemAdmin: true } } } } },
  });
  if (u?.roleAssignments.some((a) => a.role.isSystemAdmin)) throw new Error("เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการบัญชีผู้ดูแลระบบได้");
}

/** ลบผู้ใช้ (AppUser + Supabase auth + รูป) — ลบตัวเองไม่ได้ */
export async function deleteUser(input: { id: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("users:manage");
    const u = await prisma.appUser.findUnique({ where: { id: input.id } });
    if (!u) return { ok: false, error: "ไม่พบผู้ใช้" };
    if (op.email && u.email.toLowerCase() === op.email.toLowerCase()) return { ok: false, error: "ลบบัญชีตัวเองไม่ได้" };
    await assertMayManageUser(op, { id: input.id });
    await assertNotProtectedUser(prisma, { id: input.id }, op.email, { ownerToo: true });

    const admin = createAdminClient();
    // ลบ auth user (หาโดย email) — perPage กว้าง: ค่าเริ่มต้นคืนแค่ 50 คนแรก
    const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const authUser = data.users.find((x) => x.email?.toLowerCase() === u.email.toLowerCase());
    if (authUser) await admin.auth.admin.deleteUser(authUser.id).catch(() => {});
    // ลบรูปใน storage
    if (u.photoPath) await admin.storage.from(MEDIA_BUCKET).remove([u.photoPath]).catch(() => {});

    await prisma.appUser.delete({ where: { id: input.id } });
    await logAudit({ entity: "user", entityRef: u.email, action: "delete", byEmail: op.email, summary: "ลบผู้ใช้" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setUserRoles(input: { id: number; roleIds: number[] }): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    await assertNotProtectedUser(prisma, { id: input.id }, op.email);
    await applyUserRoles(prisma, input.id, input.roleIds);
    const u = await prisma.appUser.findUniqueOrThrow({ where: { id: input.id }, select: { email: true } });
    await logAudit({ entity: "user", entityRef: u.email, action: "update", byEmail: op.email, summary: `กำหนดบทบาท ${input.roleIds.length} บทบาท` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setUserActive(input: { id: number; isActive: boolean }): Promise<ActionResult> {
  try {
    const op = await requireCap("users:manage");
    await assertMayManageUser(op, { id: input.id });
    await assertNotProtectedUser(prisma, { id: input.id }, op.email);
    if (!input.isActive) await assertAdminRemains(prisma, input.id);
    const u = await prisma.appUser.update({ where: { id: input.id }, data: { isActive: input.isActive }, select: { email: true } });
    // ปิดใช้งานแล้ว session ที่ค้างอยู่หลุดเองที่ด่านกลางของ (main)/layout และ requireAuth ทุก action
    await logAudit({ entity: "user", entityRef: u.email, action: "update", byEmail: op.email, summary: input.isActive ? "เปิดใช้งานผู้ใช้" : "ปิดใช้งานผู้ใช้" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** รีเซ็ตรหัสผ่านผู้ใช้ (แอดมินรีเซ็ตแทนคนอื่น) — บันทึก audit เสมอ ไม่ว่าจะสำเร็จหรือพลาด
 *  เพื่อให้ตามรอยได้ว่าใครเป็นคนสั่งรีเซ็ตรหัสผ่านของใคร (accountability สำหรับ action ที่กระทบ
 *  ความปลอดภัยบัญชีคนอื่นโดยตรง) */
export async function resetUserPassword(input: { email: string; password: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("users:manage");
    if (input.password.length < 8) return { ok: false, error: "รหัสผ่านต้อง ≥ 8 ตัว" };
    await assertMayManageUser(op, { email: input.email });
    await assertNotProtectedUser(prisma, { email: input.email }, op.email);
    const admin = createAdminClient();
    const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const user = data.users.find((u) => u.email?.toLowerCase() === input.email.toLowerCase());
    if (!user) return { ok: false, error: "ไม่พบผู้ใช้ในระบบ auth" };
    const { error } = await admin.auth.admin.updateUserById(user.id, { password: input.password });
    if (error) return { ok: false, error: error.message };
    await logAudit({ entity: "user", entityRef: input.email, action: "update", byEmail: op.email, summary: "แอดมินรีเซ็ตรหัสผ่านผู้ใช้" });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ผู้ใช้เปลี่ยนรหัสผ่านของตัวเอง (ไม่ต้องพึ่ง admin) */
export async function changeOwnPassword(input: { password: string }): Promise<ActionResult> {
  try {
    const op = await getOperator();
    if (!op.email) return { ok: false, error: "ไม่พบเซสชัน กรุณาเข้าสู่ระบบใหม่" };
    if (input.password.length < 8) return { ok: false, error: "รหัสผ่านต้อง ≥ 8 ตัว" };
    const supabase = await createClient(); // session-scoped → อัปเดตของผู้ใช้ปัจจุบัน
    const { error } = await supabase.auth.updateUser({ password: input.password });
    if (error) return { ok: false, error: error.message };
    await logAudit({ entity: "user", entityRef: op.email, action: "update", byEmail: op.email, summary: "เปลี่ยนรหัสผ่านตนเอง" });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
