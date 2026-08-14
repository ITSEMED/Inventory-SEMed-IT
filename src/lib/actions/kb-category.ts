"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";

export type ActionResult = { ok: boolean; error?: string; id?: number };

function revalidateKb() {
  revalidatePath("/kb");
  revalidatePath("/kb/article/[id]", "page");
  revalidatePath("/settings");
}

export async function createKbCategory(input: { name: string; code?: string | null }): Promise<ActionResult> {
  try {
    await requireAdmin();
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อหมวด" };
    // กันชื่อหมวดซ้ำ — ไม่มี unique บนชื่อใน schema หมวดซ้ำจะทำให้บทความแตกกระจายคนละหมวดที่จริงเป็นเรื่องเดียวกัน
    const dup = await prisma.kbCategory.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    if (dup) return { ok: false, error: `มีหมวด "${dup.name}" อยู่แล้ว` };
    const row = await prisma.kbCategory.create({ data: { name, code: input.code?.trim() || null } });
    revalidateKb();
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function renameKbCategory(input: { id: number; name: string; code?: string | null }): Promise<ActionResult> {
  try {
    await requireAdmin();
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อหมวด" };
    await prisma.kbCategory.update({ where: { id: input.id }, data: { name, code: input.code?.trim() || null } });
    revalidateKb();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteKbCategory(id: number): Promise<ActionResult> {
  try {
    await requireAdmin();
    const count = await prisma.kbArticle.count({ where: { kbCategoryId: id, deletedAt: null } });
    if (count > 0) return { ok: false, error: `ลบไม่ได้ ยังมีบทความผูกอยู่ ${count} เรื่อง — ย้ายหมวดบทความก่อน` };
    await prisma.kbCategory.delete({ where: { id } });
    revalidateKb();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
