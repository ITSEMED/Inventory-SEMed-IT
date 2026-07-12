"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireCap, getOperator } from "./_session";
import { logAudit } from "./audit";
import type { UserRole } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

/** รวมชื่อจริง+นามสกุล → fullName (sync ไว้เพื่อ backward-compat) */
function combineName(first?: string | null, last?: string | null): string | null {
  const n = [first?.trim(), last?.trim()].filter(Boolean).join(" ");
  return n || null;
}

export async function listUsers() {
  return prisma.appUser.findMany({ orderBy: [{ role: "asc" }, { email: "asc" }] });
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
async function ensureEmployeeCode(employeeId: number): Promise<void> {
  const e = await prisma.employee.findUnique({ where: { id: employeeId }, select: { employeeCode: true } });
  if (e && !e.employeeCode) {
    const code = `EMP-${String(employeeId).padStart(5, "0")}`;
    // กันชนกรณีมีรหัสนี้อยู่แล้ว (ไม่ทำให้ transaction ล้ม)
    await prisma.employee.update({ where: { id: employeeId }, data: { employeeCode: code } }).catch(() => {});
  }
}

/** Backfill: ผูก AppUser ทุกคนกับ Employee + ออกรหัสพนักงานให้ทุกคนที่ยังไม่มี
 *  ทำให้ผู้ใช้เว็บทุกคนโผล่ในแท็บพนักงาน และมีรหัสแสดงบนการ์ด */
export async function backfillUserEmployees(): Promise<ActionResult & { linked?: number; coded?: number }> {
  try {
    const op = await requireCap("users:manage");
    const users = await prisma.appUser.findMany({ select: { id: true, email: true, fullName: true, phone: true, jobTitle: true } });
    let linked = 0;
    for (const u of users) {
      const before = await prisma.appUser.findUnique({ where: { id: u.id }, select: { employeeId: true } });
      await ensureEmployeeLink(u.id, { email: u.email, fullName: u.fullName, phone: u.phone, jobTitle: u.jobTitle });
      if (!before?.employeeId) linked++;
    }
    // ออกรหัสให้พนักงานที่เหลือ (รวมพนักงานที่ไม่ได้ผูกกับ user) ที่ยังไม่มีรหัส
    const noCode = await prisma.employee.findMany({ where: { employeeCode: null, deletedAt: null }, select: { id: true } });
    for (const e of noCode) await ensureEmployeeCode(e.id);
    await logAudit({ entity: "user", action: "update", byEmail: op.email, summary: `Backfill ผูกผู้ใช้↔พนักงาน + ออกรหัส (${linked} รายใหม่, ${noCode.length} รหัส)` });
    revalidatePath("/settings");
    return { ok: true, linked, coded: noCode.length };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** สร้างผู้ใช้ใหม่ (Supabase auth + AppUser) */
export async function createUser(input: { email: string; password: string; firstName?: string; lastName?: string; jobTitle?: string; phone?: string; role: UserRole }): Promise<ActionResult & { id?: number }> {
  try {
    const op = await requireCap("users:manage");
    const email = input.email.trim().toLowerCase();
    if (!email || !input.password || input.password.length < 12) return { ok: false, error: "อีเมล/รหัสผ่านไม่ถูกต้อง (รหัส ≥ 12 ตัว)" };
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.createUser({ email, password: input.password, email_confirm: true });
    if (error && !/already been registered/i.test(error.message)) return { ok: false, error: error.message };
    const firstName = input.firstName?.trim() || null;
    const lastName = input.lastName?.trim() || null;
    const jobTitle = input.jobTitle?.trim() || null;
    const phone = input.phone?.trim() || null;
    const fullName = combineName(firstName, lastName);
    const row = await prisma.appUser.upsert({
      where: { email },
      create: { email, firstName, lastName, jobTitle, phone, fullName, role: input.role },
      update: { firstName, lastName, jobTitle, phone, fullName, role: input.role, isActive: true },
    });
    await ensureEmployeeLink(row.id, { email, fullName, phone, jobTitle });
    await logAudit({ entity: "user", entityRef: email, action: "create", byEmail: op.email, summary: `เพิ่มผู้ใช้ (${input.role})` });
    revalidatePath("/settings");
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้ไขข้อมูลผู้ใช้ (ชื่อ-สกุล/ตำแหน่ง/สิทธิ์) */
export async function updateUser(input: { id: number; firstName?: string; lastName?: string; jobTitle?: string; phone?: string; role?: UserRole }): Promise<ActionResult> {
  try {
    const op = await requireCap("users:manage");
    const firstName = input.firstName?.trim() || null;
    const lastName = input.lastName?.trim() || null;
    const u = await prisma.appUser.update({
      where: { id: input.id },
      data: {
        firstName, lastName,
        jobTitle: input.jobTitle?.trim() || null,
        phone: input.phone?.trim() || null,
        fullName: combineName(firstName, lastName),
        ...(input.role ? { role: input.role } : {}),
      },
    });
    await ensureEmployeeLink(u.id, { email: u.email, fullName: u.fullName, phone: u.phone, jobTitle: u.jobTitle });
    await logAudit({ entity: "user", entityRef: u.email, action: "update", byEmail: op.email, summary: "แก้ไขข้อมูลผู้ใช้" });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ลบผู้ใช้ (AppUser + Supabase auth + รูป) — ลบตัวเองไม่ได้ */
export async function deleteUser(input: { id: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("users:manage");
    const u = await prisma.appUser.findUnique({ where: { id: input.id } });
    if (!u) return { ok: false, error: "ไม่พบผู้ใช้" };
    if (op.email && u.email.toLowerCase() === op.email.toLowerCase()) return { ok: false, error: "ลบบัญชีตัวเองไม่ได้" };

    const admin = createAdminClient();
    // ลบ auth user (หาโดย email)
    const { data } = await admin.auth.admin.listUsers();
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

export async function setUserRole(input: { id: number; role: UserRole }): Promise<ActionResult> {
  try {
    const op = await requireCap("users:manage");
    const u = await prisma.appUser.update({ where: { id: input.id }, data: { role: input.role } });
    await logAudit({ entity: "user", entityRef: u.email, action: "update", byEmail: op.email, summary: `เปลี่ยนสิทธิ์เป็น ${input.role}` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setUserActive(input: { id: number; isActive: boolean }): Promise<ActionResult> {
  try {
    await requireCap("users:manage");
    await prisma.appUser.update({ where: { id: input.id }, data: { isActive: input.isActive } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** รีเซ็ตรหัสผ่านผู้ใช้ */
export async function resetUserPassword(input: { email: string; password: string }): Promise<ActionResult> {
  try {
    await requireCap("users:manage");
    if (input.password.length < 12) return { ok: false, error: "รหัสผ่านต้อง ≥ 12 ตัว" };
    const admin = createAdminClient();
    const { data } = await admin.auth.admin.listUsers();
    const user = data.users.find((u) => u.email?.toLowerCase() === input.email.toLowerCase());
    if (!user) return { ok: false, error: "ไม่พบผู้ใช้ในระบบ auth" };
    const { error } = await admin.auth.admin.updateUserById(user.id, { password: input.password });
    if (error) return { ok: false, error: error.message };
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
    if (input.password.length < 12) return { ok: false, error: "รหัสผ่านต้อง ≥ 12 ตัว" };
    const supabase = await createClient(); // session-scoped → อัปเดตของผู้ใช้ปัจจุบัน
    const { error } = await supabase.auth.updateUser({ password: input.password });
    if (error) return { ok: false, error: error.message };
    await logAudit({ entity: "user", entityRef: op.email, action: "update", byEmail: op.email, summary: "เปลี่ยนรหัสผ่านตนเอง" });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
