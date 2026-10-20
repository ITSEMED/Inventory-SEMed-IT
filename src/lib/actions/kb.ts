"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { generateTrackToken } from "@/lib/track-token-server";
import { nextKbArticleCode, parseKbArticleRunning } from "@/lib/utils/kb-code";

export type ActionResult = { success: boolean; error?: string; id?: number; token?: string };

export type KbArticleInput = {
  title: string;
  summary?: string | null;
  contentMd: string;
  published?: boolean;
  kbCategoryId?: number | null;
  tags?: string[];
};

function revalidateAll() {
  revalidatePath("/kb");
  revalidatePath("/kb/article/[id]", "page");
  // /kb ครอบด้วย unstable_cache — updateTag คู่กับ revalidatePath เสมอ
  updateTag(PAGE_CACHE_TAGS.kb);
}

// trim, ตัดความยาว, ตัดซ้ำแบบไม่สนตัวพิมพ์เล็กใหญ่ (เก็บตัวพิมพ์ที่พิมพ์มาก่อน)
function normalizeTags(tags?: string[]): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const name = raw.trim().slice(0, 50);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

// ลบแท็กเดิมของบทความทั้งหมดแล้วผูกใหม่ตามรายชื่อที่ส่งมา — upsert ตามชื่อกันแท็กซ้ำข้ามบทความ
async function syncKbArticleTags(tx: Prisma.TransactionClient, articleId: number, tagNames: string[]) {
  await tx.kbArticleTag.deleteMany({ where: { kbArticleId: articleId } });
  for (const name of tagNames) {
    const tag = await tx.kbTag.upsert({ where: { name }, update: {}, create: { name } });
    await tx.kbArticleTag.create({ data: { kbArticleId: articleId, kbTagId: tag.id } });
  }
}

export async function createKbArticle(input: KbArticleInput): Promise<ActionResult> {
  try {
    const op = await requireCap("kb:create");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อเรื่อง" };
    if (!input.contentMd.trim()) return { success: false, error: "กรุณากรอกเนื้อหา" };

    // กันชื่อเรื่องซ้ำเป๊ะ (ไม่ตัดสิทธิ์เอกสารคนละประเภทของเครื่องเดียวกัน เช่น "...วิธีใช้งาน" vs "...วิธีแก้ปัญหา"
    // ยังสร้างได้ปกติเพราะชื่อไม่ตรงกันเป๊ะ) — กันแค่เคสพนักงานต่างคนเขียนบทความชื่อเดียวกันซ้ำโดยไม่รู้ว่ามีอยู่แล้ว
    const dupTitle = await prisma.kbArticle.findFirst({ where: { title: { equals: title, mode: "insensitive" } }, select: { publicToken: true } });
    if (dupTitle) return { success: false, error: `มีบทความชื่อ "${title}" อยู่แล้ว — แก้ไขบทความเดิมแทนถ้าเป็นเรื่องเดียวกัน` };

    const gregorianYear = new Date().getFullYear();
    const buddhistYear = gregorianYear + 543;
    const tags = normalizeTags(input.tags);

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
          const article = await tx.kbArticle.create({
            data: {
              publicToken: generateTrackToken(),
              articleCode,
              title, summary: input.summary?.trim() || null,
              contentMd: input.contentMd, published: input.published ?? true,
              kbCategoryId: input.kbCategoryId ?? null,
              createdByEmail: op.email ?? null,
            },
            select: { id: true, publicToken: true, articleCode: true },
          });
          if (tags.length) await syncKbArticleTags(tx, article.id, tags);
          return article;
        });
        break;
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue;
        throw e;
      }
    }
    await logAudit({ entity: "kb_article", entityId: created.id, entityRef: created.articleCode, action: "create", byEmail: op.email, summary: `เขียนบทความ "${title}"${input.published === false ? " (ร่าง)" : ""}` });
    revalidateAll();
    return { success: true, id: created.id, token: created.publicToken };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateKbArticle(id: number, input: KbArticleInput): Promise<ActionResult> {
  try {
    const op = await requireCap("kb:update");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อเรื่อง" };
    if (!input.contentMd.trim()) return { success: false, error: "กรุณากรอกเนื้อหา" };
    const existing = await prisma.kbArticle.findUnique({ where: { id }, select: { deletedAt: true, contentMd: true, articleCode: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบเอกสาร" };
    const contentChanged = existing.contentMd !== input.contentMd;
    const tags = normalizeTags(input.tags);
    await prisma.$transaction(async (tx) => {
      await tx.kbArticle.update({
        where: { id },
        data: {
          title, summary: input.summary?.trim() || null, contentMd: input.contentMd, published: input.published ?? true,
          kbCategoryId: input.kbCategoryId ?? null,
          updatedByEmail: op.email ?? null,
          ...(contentChanged ? { version: { increment: 1 } } : {}),
        },
      });
      await syncKbArticleTags(tx, id, tags);
    });
    await logAudit({ entity: "kb_article", entityId: id, entityRef: existing.articleCode, action: "update", byEmail: op.email, summary: `แก้ไขบทความ "${title}"${contentChanged ? " (เนื้อหาเปลี่ยน ขึ้นเวอร์ชันใหม่)" : ""}` });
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
    // endpoint นี้เรียกได้โดยไม่ล็อกอิน (หน้าสาธารณะ) — นับเฉพาะบทความที่ยังไม่ถูกลบ ไม่ให้ไล่ id ปั่นตัวเลขของบทความในถังขยะ
    await prisma.kbArticle.updateMany({ where: { id, deletedAt: null }, data: { viewCount: { increment: 1 } } });
  } catch {
    // เอกสารอาจถูกลบไปแล้ว — เงียบไว้ ไม่ใช่ error ที่ user ต้องรู้
  }
}

// โหวต helpful/not-helpful จากหน้าสแกน QR สาธารณะ (/kb/[token]) — ไม่ล็อกอิน กันโหวตซ้ำด้วย localStorage ฝั่ง client เท่านั้น
export async function voteKbArticleFeedback(publicToken: string, helpful: boolean): Promise<{ ok: boolean }> {
  try {
    // โหวตได้เฉพาะบทความที่เผยแพร่และยังไม่ถูกลบ (หน้าที่คนนอกเห็นจริง)
    const r = await prisma.kbArticle.updateMany({
      where: { publicToken, published: true, deletedAt: null },
      data: helpful ? { helpfulCount: { increment: 1 } } : { notHelpfulCount: { increment: 1 } },
    });
    return { ok: r.count > 0 };
  } catch {
    return { ok: false };
  }
}

// สลับเผยแพร่/ร่างแบบเร็วจากหน้ารายละเอียด โดยไม่ต้องเข้าหน้าแก้ไขเต็ม
export async function setKbArticleStatus(id: number, published: boolean): Promise<ActionResult> {
  try {
    const op = await requireCap("kb:update");
    const row = await prisma.kbArticle.update({ where: { id }, data: { published }, select: { articleCode: true, title: true } });
    await logAudit({ entity: "kb_article", entityId: id, entityRef: row.articleCode, action: "update", byEmail: op.email, summary: `${published ? "เผยแพร่" : "เปลี่ยนเป็นร่าง"}บทความ "${row.title}"` });
    revalidateAll();
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteKbArticle(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("kb:delete");
    const row = await prisma.kbArticle.update({ where: { id }, data: { deletedAt: new Date() }, select: { articleCode: true, title: true } });
    await logAudit({ entity: "kb_article", entityId: id, entityRef: row.articleCode, action: "delete", byEmail: op.email, summary: `ลบบทความ "${row.title}"` });
    revalidateAll();
    return { success: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return { success: false, error: "เอกสารนี้ถูกลบไปแล้ว" };
    return { success: false, error: (e as Error).message };
  }
}
