import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { getSignedUrls } from "@/lib/media";
import { KbList, type KbArticleCard, type KbCategoryOpt } from "@/components/kb/kb-list";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

export default async function KbListPage() {
  const [articles, categories] = await Promise.all([
    prisma.kbArticle.findMany({
      where: { deletedAt: null },
      include: {
        attachments: { orderBy: { createdAt: "desc" } },
        kbCategory: { select: { id: true, name: true } },
        tags: { select: { tag: { select: { name: true } } } },
      },
      orderBy: { updatedAt: "desc" },
      // เดิมไม่จำกัดแถวเลย ดึง contentMd (เนื้อหาเต็ม) + ไฟล์แนบของทุกบทความทุกครั้ง — ใส่เพดานกันคลัง
      // ความรู้โตแล้วหน้าเว็บหนักขึ้นเรื่อย ๆ โดยไม่มีใครรู้ตัว (บทความปัจจุบันยังห่างไกลตัวเลขนี้มาก)
      take: 300,
    }),
    prisma.kbCategory.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
  ]);

  const allPaths = articles.flatMap((a) => a.attachments.map((x) => x.filePath));
  const signed = allPaths.length ? await getSignedUrls(allPaths) : {};
  const base = siteUrl();

  const cards: KbArticleCard[] = articles.map((a) => ({
    id: a.id, publicToken: a.publicToken, articleCode: a.articleCode, title: a.title, summary: a.summary, contentMd: a.contentMd,
    published: a.published, kbCategoryId: a.kbCategoryId, kbCategoryName: a.kbCategory?.name ?? null, viewCount: a.viewCount,
    attachments: a.attachments.map((x) => ({ id: x.id, fileName: x.fileName, contentType: x.contentType, url: signed[x.filePath] ?? null })),
    tags: a.tags.map((t) => t.tag.name),
  }));

  const categoryOpts: KbCategoryOpt[] = categories.map((c) => ({
    id: c.id, name: c.name, code: c.code, count: cards.filter((a) => a.kbCategoryId === c.id).length,
  }));

  const topViewed = [...cards].sort((a, b) => b.viewCount - a.viewCount).slice(0, 5);

  return (
    <PageShell title="คลังความรู้ (KEDB)" subtitle="เอกสารวิธีแก้ปัญหาต่อรุ่นอุปกรณ์ — ปริ้น QR ไปแปะเครื่องได้ทันที ไม่ต้องล็อกอินสแกน">
      <KbList
        articles={cards}
        categories={categoryOpts}
        topViewed={topViewed}
        publicBaseUrl={base}
      />
    </PageShell>
  );
}
