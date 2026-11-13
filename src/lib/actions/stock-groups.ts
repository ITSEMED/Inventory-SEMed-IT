"use server";

// กลุ่มของคลังสต็อก (ตั้งค่า › กลุ่มคลังสต็อก) — แยกจากหมวดทรัพย์สิน 17 หมวด (AssetCategory)
// กลุ่มใช้จัดของในหน้าคลัง ตัวกรอง และรอบนับสต็อก · หมวดทรัพย์สินของรายการยังใช้ออกเลขครุภัณฑ์เหมือนเดิม
import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";

export type StockGroupResult = { ok: boolean; error?: string; id?: number };

const MAX_NAME = 100;

function revalidateGroups() {
  revalidatePath("/settings");
  revalidatePath("/stock");
  revalidatePath("/stock/count");
  updateTag(PAGE_CACHE_TAGS.stock);
}

function cleanName(raw: string): { name?: string; error?: string } {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return { error: "กรอกชื่อกลุ่มก่อน" };
  if (name.length > MAX_NAME) return { error: `ชื่อกลุ่มยาวได้ไม่เกิน ${MAX_NAME} ตัวอักษร` };
  return { name };
}

async function findDuplicate(name: string, exceptId?: number) {
  return prisma.stockGroup.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { name: true },
  });
}

export async function createStockGroup(input: { name: string }): Promise<StockGroupResult> {
  try {
    const op = await requireAdmin();
    const { name, error } = cleanName(input.name ?? "");
    if (!name) return { ok: false, error };
    const dup = await findDuplicate(name);
    if (dup) return { ok: false, error: `มีกลุ่ม "${dup.name}" อยู่แล้ว` };
    const row = await prisma.stockGroup.create({ data: { name } });
    await logAudit({ entity: "stock_group", entityId: row.id, entityRef: name, action: "create", byEmail: op.email, summary: `เพิ่มกลุ่มคลังสต็อก "${name}"` });
    revalidateGroups();
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function renameStockGroup(input: { id: number; name: string }): Promise<StockGroupResult> {
  try {
    const op = await requireAdmin();
    const { name, error } = cleanName(input.name ?? "");
    if (!name) return { ok: false, error };
    const before = await prisma.stockGroup.findUnique({ where: { id: input.id }, select: { name: true } });
    if (!before) return { ok: false, error: "ไม่พบกลุ่มนี้ อาจถูกลบไปแล้ว" };
    const dup = await findDuplicate(name, input.id);
    if (dup) return { ok: false, error: `มีกลุ่ม "${dup.name}" อยู่แล้ว` };
    await prisma.stockGroup.update({ where: { id: input.id }, data: { name } });
    await logAudit({ entity: "stock_group", entityId: input.id, entityRef: name, action: "update", byEmail: op.email, summary: before.name !== name ? `เปลี่ยนชื่อกลุ่มคลังสต็อก "${before.name}" → "${name}"` : `แก้ไขกลุ่มคลังสต็อก "${name}"` });
    revalidateGroups();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteStockGroup(id: number): Promise<StockGroupResult> {
  try {
    const op = await requireAdmin();
    const row = await prisma.stockGroup.findUnique({ where: { id }, select: { name: true, _count: { select: { items: true, countSessions: true } } } });
    if (!row) return { ok: false, error: "ไม่พบกลุ่มนี้ อาจถูกลบไปแล้ว" };
    // นับรวมรายการที่ปิดใช้งานแล้วด้วย — ลบกลุ่มทิ้งแล้วรายการเก่าจะหลุดกลุ่มเงียบ ๆ
    if (row._count.items > 0) return { ok: false, error: `ลบไม่ได้ — ยังมี ${row._count.items} รายการผูกอยู่ ย้ายรายการไปกลุ่มอื่นก่อน` };
    if (row._count.countSessions > 0) return { ok: false, error: `ลบไม่ได้ — มีรอบนับสต็อกของกลุ่มนี้ ${row._count.countSessions} รอบ (เก็บเป็นประวัติ)` };
    await prisma.stockGroup.delete({ where: { id } });
    await logAudit({ entity: "stock_group", entityId: id, entityRef: row.name, action: "delete", byEmail: op.email, summary: `ลบกลุ่มคลังสต็อก "${row.name}"` });
    revalidateGroups();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
