"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { LOOKUP_TAGS } from "@/lib/lookups";

type ActionResult = { ok: boolean; error?: string; id?: number };

/** ตำแหน่งงานโผล่เป็น dropdown ในฟอร์มพนักงาน/ผู้ใช้ทั้งระบบ — revalidate cache เดียวกับ masterdata อื่นๆ */
function revalidatePositions() {
  revalidatePath("/settings");
  updateTag(LOOKUP_TAGS.employees);
}

export async function listPositions() {
  await requireCap("masterdata:update");
  return prisma.position.findMany({ orderBy: { name: "asc" } });
}

export async function createPosition(input: { name: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:create");
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อตำแหน่ง" };
    const dup = await prisma.position.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    if (dup) return { ok: false, error: `มีตำแหน่ง "${dup.name}" อยู่แล้ว` };
    const row = await prisma.position.create({ data: { name } });
    await logAudit({ entity: "position", entityId: row.id, entityRef: name, action: "create", byEmail: op.email, summary: `เพิ่มตำแหน่ง "${name}"` });
    revalidatePositions();
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function renamePosition(input: { id: number; name: string }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:update");
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อตำแหน่ง" };
    const old = await prisma.position.findUnique({ where: { id: input.id } });
    if (!old) return { ok: false, error: "ไม่พบตำแหน่งนี้" };
    // ต้องอัปเดต jobTitle ที่พนักงาน/ผู้ใช้เก็บเป็น string อิสระให้ตรงชื่อใหม่ด้วย ไม่งั้นข้อมูลจะแยกจาก master list
    await prisma.$transaction([
      prisma.position.update({ where: { id: input.id }, data: { name } }),
      prisma.employee.updateMany({ where: { jobTitle: old.name }, data: { jobTitle: name } }),
      prisma.appUser.updateMany({ where: { jobTitle: old.name }, data: { jobTitle: name } }),
    ]);
    if (old.name !== name) await logAudit({ entity: "position", entityId: input.id, entityRef: name, action: "update", byEmail: op.email, summary: `เปลี่ยนชื่อตำแหน่ง "${old.name}" → "${name}"` });
    revalidatePositions();
    return { ok: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { ok: false, error: "มีตำแหน่งชื่อนี้อยู่แล้ว" };
    return { ok: false, error: (e as Error).message };
  }
}

export async function deletePosition(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:delete");
    const pos = await prisma.position.findUnique({ where: { id } });
    if (!pos) return { ok: false, error: "ไม่พบตำแหน่งนี้" };
    const [empCount, userCount] = await Promise.all([
      prisma.employee.count({ where: { jobTitle: pos.name } }),
      prisma.appUser.count({ where: { jobTitle: pos.name } }),
    ]);
    if (empCount + userCount > 0) return { ok: false, error: `ลบไม่ได้ ยังมี ${empCount + userCount} คนใช้ตำแหน่งนี้อยู่ — ใช้ "รวม" แทน` };
    await prisma.position.delete({ where: { id } });
    await logAudit({ entity: "position", entityId: id, entityRef: pos.name, action: "delete", byEmail: op.email, summary: `ลบตำแหน่ง "${pos.name}"` });
    revalidatePositions();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** รวมตำแหน่งที่สะกดต่างกันแต่หมายถึงตำแหน่งเดียวกัน: ย้าย jobTitle ของทุกคนจากต้นทาง → ปลายทาง แล้วลบต้นทาง */
export async function mergePosition(input: { fromId: number; toId: number }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    if (input.fromId === input.toId) return { ok: false, error: "เลือกคนละตำแหน่ง" };
    const [from, to] = await Promise.all([
      prisma.position.findUnique({ where: { id: input.fromId } }),
      prisma.position.findUnique({ where: { id: input.toId } }),
    ]);
    if (!from || !to) return { ok: false, error: "ไม่พบตำแหน่งที่เลือก" };
    await prisma.$transaction([
      prisma.employee.updateMany({ where: { jobTitle: from.name }, data: { jobTitle: to.name } }),
      prisma.appUser.updateMany({ where: { jobTitle: from.name }, data: { jobTitle: to.name } }),
      prisma.position.delete({ where: { id: input.fromId } }),
    ]);
    await logAudit({ entity: "position", entityId: input.toId, action: "update", byEmail: op.email, summary: `รวมตำแหน่ง "${from.name}" เข้ากับ "${to.name}"` });
    revalidatePositions();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
