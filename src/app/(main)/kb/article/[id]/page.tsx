import { PageShell } from "@/components/layout/page-shell";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { KbViewTracker } from "@/components/kb/kb-view-tracker";
import { KbArticleView } from "@/components/kb/kb-article-view";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

export default async function KbDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const denied = await viewGate("kb:view");
  if (denied) return denied;
  const { id } = await params;
  const articleId = Number(id);
  if (!Number.isFinite(articleId)) notFound();

  const article = await prisma.kbArticle.findUnique({
    where: { id: articleId },
    include: {
      kbCategory: { select: { id: true, name: true } },
      attachments: { orderBy: { createdAt: "asc" } },
      tags: { include: { tag: { select: { name: true } } } },
    },
  });
  if (!article || article.deletedAt) notFound();

  const paths = article.attachments.map((a) => a.filePath);
  const signed = paths.length ? await getSignedUrls(paths) : {};

  return (
    <PageShell title={article.title} subtitle={article.articleCode}>
      <KbViewTracker articleId={article.id} />
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <KbArticleView
            publicBaseUrl={siteUrl()}
            article={{
              id: article.id, publicToken: article.publicToken, articleCode: article.articleCode, title: article.title,
              summary: article.summary, contentMd: article.contentMd, published: article.published, version: article.version,
              viewCount: article.viewCount, helpfulCount: article.helpfulCount, notHelpfulCount: article.notHelpfulCount,
              createdByEmail: article.createdByEmail, updatedByEmail: article.updatedByEmail,
              createdAt: article.createdAt.toISOString(), updatedAt: article.updatedAt.toISOString(),
              categoryName: article.kbCategory?.name ?? null,
            }}
            files={article.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null }))}
            tags={article.tags.map((t) => t.tag.name)}
          />
        </div>
      </div>
    </PageShell>
  );
}
