"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { generateTrackToken } from "@/lib/track-token-server";

export type ActionResult = { success: boolean; error?: string; id?: number; token?: string };

export type KbArticleInput = {
  title: string;
  summary?: string | null;
  contentMd: string;
  published?: boolean;
  categoryId?: number | null;
};

function revalidateAll() {
  revalidatePath("/kb");
}

export async function createKbArticle(input: KbArticleInput): Promise<ActionResult> {
  try {
    const op = await requireCap("kb:write");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อเรื่อง" };
    if (!input.contentMd.trim()) return { success: false, error: "กรุณากรอกเนื้อหา" };

    let created;
    for (let attempt = 0; ; attempt++) {
      try {
        created = await prisma.kbArticle.create({
          data: {
            publicToken: generateTrackToken(),
            title, summary: input.summary?.trim() || null,
            contentMd: input.contentMd, published: input.published ?? true,
            categoryId: input.categoryId ?? null,
            createdByEmail: op.email ?? null,
          },
          select: { id: true, publicToken: true },
        });
        break;
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue;
        throw e;
      }
    }
    revalidateAll();
    return { success: true, id: created.id, token: created.publicToken };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateKbArticle(id: number, input: KbArticleInput): Promise<ActionResult> {
  try {
    await requireCap("kb:write");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อเรื่อง" };
    if (!input.contentMd.trim()) return { success: false, error: "กรุณากรอกเนื้อหา" };
    const existing = await prisma.kbArticle.findUnique({ where: { id }, select: { deletedAt: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบเอกสาร" };
    await prisma.kbArticle.update({
      where: { id },
      data: {
        title, summary: input.summary?.trim() || null, contentMd: input.contentMd, published: input.published ?? true,
        categoryId: input.categoryId ?? null,
      },
    });
    revalidateAll();
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteKbArticle(id: number): Promise<ActionResult> {
  try {
    await requireCap("kb:write");
    await prisma.kbArticle.update({ where: { id }, data: { deletedAt: new Date() } });
    revalidateAll();
    return { success: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return { success: false, error: "เอกสารนี้ถูกลบไปแล้ว" };
    return { success: false, error: (e as Error).message };
  }
}
