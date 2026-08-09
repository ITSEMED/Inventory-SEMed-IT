"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { DEFAULT_ROLE_CAPS, ALL_CAPS } from "@/lib/permissions";
import type { UserRole } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

// sentinel: บอกว่า role นี้ "ตั้งค่าแล้ว" แม้จะไม่มี cap เลย (แยกจาก 'ยังไม่ตั้งค่า' = ใช้ default)
const CONFIGURED = "_";

/** สิทธิ์ที่มีผลจริงต่อ role (config หรือ default) — ตัด sentinel ออก */
export async function getRolePermissions(): Promise<Record<UserRole, string[]>> {
  await requireCap("users:manage");
  const rows = await prisma.rolePermission.findMany();
  const configured: Record<string, boolean> = {};
  const byRole: Record<UserRole, string[]> = { admin: [], staff: [], viewer: [] };
  for (const r of rows) {
    configured[r.role] = true;
    if (r.capability !== CONFIGURED) byRole[r.role].push(r.capability);
  }
  (["admin", "staff", "viewer"] as UserRole[]).forEach((role) => {
    if (!configured[role]) byRole[role] = [...DEFAULT_ROLE_CAPS[role]];
  });
  return byRole;
}

/** ตั้งสิทธิ์ของ role (staff/viewer เท่านั้น · admin ได้ทุกสิทธิ์เสมอ) */
export async function setRolePermissions(role: UserRole, caps: string[]): Promise<ActionResult> {
  try {
    const { email } = await requireCap("users:manage");
    if (role === "admin") return { ok: false, error: "ผู้ดูแลระบบมีทุกสิทธิ์เสมอ แก้ไขไม่ได้" };
    const valid = caps.filter((c) => (ALL_CAPS as string[]).includes(c));
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { role } }),
      prisma.rolePermission.createMany({
        data: [{ role, capability: CONFIGURED }, ...valid.map((capability) => ({ role, capability }))],
      }),
    ]);
    await logAudit({ entity: "role", action: "update", byEmail: email, summary: `ตั้งสิทธิ์ ${role}: ${valid.length} รายการ` });
    // requireCap() cache สิทธิ์ต่อ role ไว้ข้าม request (ดู grantedCapsFor ใน _session.ts)
    // นี่คือจุดเขียนจุดเดียวของตารางนี้ → ล้าง cache ตรงนี้ที่เดียวก็ครบ ถอนสิทธิ์แล้วมีผลทันที
    revalidateTag("role-permissions");
    revalidatePath("/settings/permissions");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
