"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { ALL_CAPS } from "@/lib/permissions";
import type { UserRole } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

/** สิทธิ์ที่มีผลจริงต่อบทบาทตั้งต้น (ตาราง role_capabilities — ADR 0021 เฟส 1) · admin ได้ทุกสิทธิ์เสมอ */
export async function getRolePermissions(): Promise<Record<UserRole, string[]>> {
  await requireCap("users:manage");
  const roles = await prisma.role.findMany({
    where: { key: { in: ["admin", "staff", "viewer"] } },
    select: { key: true, isSystemAdmin: true, capabilities: { select: { capability: true } } },
  });
  const byRole: Record<UserRole, string[]> = { admin: [...ALL_CAPS], staff: [], viewer: [] };
  for (const r of roles) {
    if (r.isSystemAdmin) continue;
    byRole[r.key as UserRole] = r.capabilities.map((c) => c.capability);
  }
  return byRole;
}

/** ตั้งสิทธิ์ของ role (staff/viewer เท่านั้น · admin ได้ทุกสิทธิ์เสมอ) */
export async function setRolePermissions(role: UserRole, caps: string[]): Promise<ActionResult> {
  try {
    const { email } = await requireCap("users:manage");
    if (role === "admin") return { ok: false, error: "ผู้ดูแลระบบมีทุกสิทธิ์เสมอ แก้ไขไม่ได้" };
    const valid = caps.filter((c) => (ALL_CAPS as string[]).includes(c));
    const target = await prisma.role.findUnique({ where: { key: role }, select: { id: true, isSystemAdmin: true } });
    if (!target) return { ok: false, error: "ไม่พบบทบาทนี้" };
    if (target.isSystemAdmin) return { ok: false, error: "ผู้ดูแลระบบมีทุกสิทธิ์เสมอ แก้ไขไม่ได้" };
    await prisma.$transaction([
      prisma.roleCapability.deleteMany({ where: { roleId: target.id } }),
      prisma.roleCapability.createMany({ data: valid.map((capability) => ({ roleId: target.id, capability })) }),
    ]);
    await logAudit({ entity: "role", action: "update", byEmail: email, summary: `ตั้งสิทธิ์ ${role}: ${valid.length} รายการ` });
    // requireCap() cache สิทธิ์ต่อบทบาทไว้ข้าม request (ดู capsOfRole ใน _session.ts)
    // นี่คือจุดเขียนจุดเดียวของตารางนี้ → ล้าง cache ตรงนี้ที่เดียวก็ครบ ถอนสิทธิ์แล้วมีผลทันที
    updateTag("role-permissions");
    revalidatePath("/settings/permissions");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
