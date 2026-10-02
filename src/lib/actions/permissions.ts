"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { ALL_CAPS } from "@/lib/permissions";

type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * จัดการบทบาท + สิทธิ์ของบทบาท (ADR 0021) — **ผู้ดูแลระบบเท่านั้น** ทุกฟังก์ชัน
 * (ไม่ใช้ users:manage: บทบาทที่ถือสิทธิ์นั้นจะยกสิทธิ์ตัวเองได้ = ช่องโหว่ยกระดับสิทธิ์)
 * ทุกจุดเขียนต้อง updateTag("role-permissions") — requireCap() cache สิทธิ์ต่อบทบาทไว้ข้าม request (ดู capsOfRole ใน _session.ts)
 */

export type RoleRow = {
  id: number;
  key: string;
  name: string;
  description: string | null;
  isSystemAdmin: boolean;
  isSystem: boolean;
  userCount: number;
  caps: string[];
};

export async function listRolesWithCaps(): Promise<RoleRow[]> {
  await requireAdmin();
  const roles = await prisma.role.findMany({
    orderBy: [{ isSystem: "desc" }, { id: "asc" }],
    include: { capabilities: { select: { capability: true } }, _count: { select: { assignments: true } } },
  });
  return roles.map((r) => ({
    id: r.id, key: r.key, name: r.name, description: r.description,
    isSystemAdmin: r.isSystemAdmin, isSystem: r.isSystem, userCount: r._count.assignments,
    // ผู้ดูแลระบบได้ทุกสิทธิ์เสมอ (ไม่เก็บแถว) — โชว์ครบเพื่อให้หน้าจออ่านตรงความจริง
    caps: r.isSystemAdmin ? [...ALL_CAPS] : r.capabilities.map((c) => c.capability),
  }));
}

const cleanName = (s: string) => s.trim().replace(/\s+/g, " ");

/** สร้างบทบาทใหม่ (ไม่ใช่ผู้ดูแลระบบ) — คัดลอกสิทธิ์จากบทบาทอื่นได้ เพื่อไม่ต้องติ๊กใหม่ทั้งหมด */
export async function createRole(input: { name: string; description?: string; copyFromRoleId?: number | null }): Promise<ActionResult<{ id: number }>> {
  try {
    const op = await requireAdmin();
    const name = cleanName(input.name);
    if (!name) return { ok: false, error: "กรอกชื่อบทบาท" };
    if (name.length > 100) return { ok: false, error: "ชื่อบทบาทยาวเกิน 100 ตัวอักษร" };
    if (await prisma.role.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } })) {
      return { ok: false, error: "มีบทบาทชื่อนี้อยู่แล้ว" };
    }
    const copyCaps = input.copyFromRoleId
      ? (await prisma.roleCapability.findMany({ where: { roleId: input.copyFromRoleId, role: { isSystemAdmin: false } }, select: { capability: true } })).map((c) => c.capability)
      : [];
    const role = await prisma.role.create({
      data: {
        key: `custom_${Date.now().toString(36)}`,
        name,
        description: input.description?.trim() || null,
        capabilities: { create: copyCaps.map((capability) => ({ capability })) },
      },
    });
    await logAudit({ entity: "role", entityId: role.id, entityRef: name, action: "create", byEmail: op.email, summary: `สร้างบทบาท "${name}"` });
    updateTag("role-permissions");
    revalidatePath("/settings/permissions");
    return { ok: true, id: role.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateRole(id: number, input: { name: string; description?: string }): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const name = cleanName(input.name);
    if (!name) return { ok: false, error: "กรอกชื่อบทบาท" };
    if (await prisma.role.findFirst({ where: { id: { not: id }, name: { equals: name, mode: "insensitive" } }, select: { id: true } })) {
      return { ok: false, error: "มีบทบาทชื่อนี้อยู่แล้ว" };
    }
    await prisma.role.update({ where: { id }, data: { name, description: input.description?.trim() || null } });
    await logAudit({ entity: "role", entityId: id, entityRef: name, action: "update", byEmail: op.email, summary: `แก้ชื่อ/คำอธิบายบทบาท "${name}"` });
    updateTag("role-permissions");
    revalidatePath("/settings/permissions");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ตั้งสิทธิ์ของบทบาท (แทนที่ทั้งชุด) — บทบาทผู้ดูแลระบบแก้ไม่ได้ (ได้ทุกสิทธิ์เสมอ) */
export async function setRoleCapabilities(roleId: number, caps: string[]): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const role = await prisma.role.findUnique({ where: { id: roleId }, select: { id: true, name: true, isSystemAdmin: true } });
    if (!role) return { ok: false, error: "ไม่พบบทบาทนี้" };
    if (role.isSystemAdmin) return { ok: false, error: "ผู้ดูแลระบบมีทุกสิทธิ์เสมอ แก้ไขไม่ได้" };
    const valid = [...new Set(caps.filter((c) => (ALL_CAPS as string[]).includes(c)))];
    await prisma.$transaction([
      prisma.roleCapability.deleteMany({ where: { roleId } }),
      prisma.roleCapability.createMany({ data: valid.map((capability) => ({ roleId, capability })) }),
    ]);
    await logAudit({ entity: "role", entityId: roleId, entityRef: role.name, action: "update", byEmail: op.email, summary: `ตั้งสิทธิ์บทบาท "${role.name}": ${valid.length} รายการ` });
    updateTag("role-permissions");
    revalidatePath("/settings/permissions");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ลบบทบาท — ลบไม่ได้ถ้าเป็นบทบาทตั้งต้น หรือยังมีผู้ใช้ผูกอยู่ (ต้องย้ายผู้ใช้ก่อน) */
export async function deleteRole(id: number): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    const role = await prisma.role.findUnique({ where: { id }, select: { name: true, isSystem: true, _count: { select: { assignments: true } } } });
    if (!role) return { ok: false, error: "ไม่พบบทบาทนี้" };
    if (role.isSystem) return { ok: false, error: "ลบบทบาทตั้งต้นไม่ได้" };
    if (role._count.assignments > 0) return { ok: false, error: `ยังมีผู้ใช้ ${role._count.assignments} คนใช้บทบาทนี้อยู่ — ย้ายไปบทบาทอื่นก่อน` };
    await prisma.role.delete({ where: { id } });
    await logAudit({ entity: "role", entityId: id, entityRef: role.name, action: "delete", byEmail: op.email, summary: `ลบบทบาท "${role.name}"` });
    updateTag("role-permissions");
    revalidatePath("/settings/permissions");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
