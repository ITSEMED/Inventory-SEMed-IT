"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { generateTrackToken } from "@/lib/track-token-server";
import { nextKbArticleCode, parseKbArticleRunning } from "@/lib/utils/kb-code";

export type ActionResult = { success: boolean; error?: string; id?: number; token?: string };

export type KbArticleInput = {
  title: string;
  summary?: string | null;
  contentMd: string;
  published?: boolean;
  kbCategoryId?: number | null;
};

function revalidateAll() {
  revalidatePath("/kb");
  revalidatePath("/kb/article/[id]", "page");
}

export async function createKbArticle(input: KbArticleInput): Promise<ActionResult> {
  try {
    const op = await requireCap("kb:write");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อเรื่อง" };
    if (!input.contentMd.trim()) return { success: false, error: "กรุณากรอกเนื้อหา" };

    const gregorianYear = new Date().getFullYear();
    const buddhistYear = gregorianYear + 543;

    let created;
    for (let attempt = 0; ; attempt++) {
      try {
        created = await prisma.$transaction(async (tx) => {
          const latest = await tx.kbArticle.findFirst({
            where: { articleCode: { startsWith: `KB-${buddhistYear}-` } },
            orderBy: { articleCode: "desc" },
            select: { articleCode: true },
          });
          const lastRunning = latest ? parseKbArticleRunning(latest.articleCode, buddhistYear) : 0;
          const articleCode = nextKbArticleCode(gregorianYear, lastRunning);
          return tx.kbArticle.create({
            data: {
              publicToken: generateTrackToken(),
              articleCode,
              title, summary: input.summary?.trim() || null,
              contentMd: input.contentMd, published: input.published ?? true,
              kbCategoryId: input.kbCategoryId ?? null,
              createdByEmail: op.email ?? null,
            },
            select: { id: true, publicToken: true },
          });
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
    const op = await requireCap("kb:write");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อเรื่อง" };
    if (!input.contentMd.trim()) return { success: false, error: "กรุณากรอกเนื้อหา" };
    const existing = await prisma.kbArticle.findUnique({ where: { id }, select: { deletedAt: true, contentMd: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบเอกสาร" };
    const contentChanged = existing.contentMd !== input.contentMd;
    await prisma.kbArticle.update({
      where: { id },
      data: {
        title, summary: input.summary?.trim() || null, contentMd: input.contentMd, published: input.published ?? true,
        kbCategoryId: input.kbCategoryId ?? null,
        updatedByEmail: op.email ?? null,
        ...(contentChanged ? { version: { increment: 1 } } : {}),
      },
    });
    revalidateAll();
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// นับ view count — เรียกจาก client component ที่ mount ครั้งเดียวตอนเข้าเพจจริงๆ (ไม่ใช่ตอน render
// ฝั่ง server ที่ router.refresh() จากการแก้ไข/แนบไฟล์บนหน้าเดียวกันก็ทำให้ re-render ได้เหมือนกัน
// ถ้านับตรงนั้นจะนับ view เกินจริงทุกครั้งที่กดบันทึก/แนบไฟล์)
export async function recordKbArticleView(id: number): Promise<void> {
  try {
    await prisma.kbArticle.update({ where: { id }, data: { viewCount: { increment: 1 } } });
  } catch {
    // เอกสารอาจถูกลบไปแล้ว — เงียบไว้ ไม่ใช่ error ที่ user ต้องรู้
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
