"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import type { UserRole } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

export async function listUsers() {
  return prisma.appUser.findMany({ orderBy: [{ role: "asc" }, { email: "asc" }] });
}

/** สร้างผู้ใช้ใหม่ (Supabase auth + AppUser) */
export async function createUser(input: { email: string; password: string; fullName?: string; role: UserRole }): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const email = input.email.trim().toLowerCase();
    if (!email || !input.password || input.password.length < 6) return { ok: false, error: "อีเมล/รหัสผ่านไม่ถูกต้อง (รหัส ≥ 6 ตัว)" };
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.createUser({ email, password: input.password, email_confirm: true });
    if (error && !/already been registered/i.test(error.message)) return { ok: false, error: error.message };
    await prisma.appUser.upsert({
      where: { email },
      create: { email, fullName: input.fullName || null, role: input.role },
      update: { fullName: input.fullName || null, role: input.role, isActive: true },
    });
    await logAudit({ entity: "user", entityRef: email, action: "create", byEmail: op.email, summary: `เพิ่มผู้ใช้ (${input.role})` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setUserRole(input: { id: number; role: UserRole }): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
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
    await requireAdmin();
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
    await requireAdmin();
    if (input.password.length < 6) return { ok: false, error: "รหัสผ่านต้อง ≥ 6 ตัว" };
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
