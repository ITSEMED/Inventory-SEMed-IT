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

export async function listKbCategories(): Promise<{ id: number; name: string; code: string | null; articleCount: number }[]> {
  const rows = await prisma.kbCategory.findMany({
    include: { _count: { select: { articles: { where: { deletedAt: null } } } } },
    orderBy: { name: "asc" },
  });
  return rows.map((r) => ({ id: r.id, name: r.name, code: r.code, articleCount: r._count.articles }));
}

export async function createKbCategory(input: { name: string; code?: string | null }): Promise<ActionResult> {
  try {
    await requireAdmin();
    const name = input.name.trim();
    if (!name) return { ok: false, error: "ต้องระบุชื่อหมวด" };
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
