import { PageShell } from "@/components/layout/page-shell";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { KbArticleForm } from "@/components/kb/kb-article-form";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

export default async function KbEditPage({ params }: { params: Promise<{ id: string }> }) {
  const denied = await viewGate("kb:view");
  if (denied) return denied;
  const { id } = await params;
  const articleId = Number(id);
  if (!Number.isFinite(articleId)) notFound();

  const [article, categories, tags] = await Promise.all([
    prisma.kbArticle.findUnique({
      where: { id: articleId },
      include: {
        kbCategory: { select: { id: true, name: true } },
        attachments: { orderBy: { createdAt: "desc" } },
        tags: { include: { tag: { select: { name: true } } } },
      },
    }),
    prisma.kbCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.kbTag.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);
  if (!article || article.deletedAt) notFound();

  const paths = article.attachments.map((a) => a.filePath);
  const signed = paths.length ? await getSignedUrls(paths) : {};

  return (
    <PageShell title="แก้ไขบทความ" subtitle={article.articleCode}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <KbArticleForm
            publicBaseUrl={siteUrl()}
            categories={categories.map((c) => ({ id: c.id, nameTh: c.name }))}
            allTags={tags.map((t) => t.name)}
            article={{
              id: article.id, publicToken: article.publicToken, title: article.title, summary: article.summary,
              contentMd: article.contentMd, published: article.published, kbCategoryId: article.kbCategoryId,
              attachments: article.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
              tags: article.tags.map((t) => t.tag.name),
            }}
          />
        </div>
      </div>
    </PageShell>
  );
}
