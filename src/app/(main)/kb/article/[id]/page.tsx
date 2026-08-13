import { PageShell } from "@/components/layout/page-shell";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { formatDate } from "@/lib/utils";
import { Card, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { MarkdownView } from "@/components/kb/markdown-view";
import { KbAttachmentGrid } from "@/components/kb/kb-attachment-grid";
import { KbDetailActions } from "@/components/kb/kb-detail-actions";
import { KbViewTracker } from "@/components/kb/kb-view-tracker";
import { KbStatusPanel } from "@/components/kb/kb-status-panel";
import { KbTagChips } from "@/components/kb/kb-tag-chips";

export const dynamic = "force-dynamic";

export default async function KbDetailPage({ params }: { params: Promise<{ id: string }> }) {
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
  const tagNames = article.tags.map((t) => t.tag.name);

  const paths = article.attachments.map((a) => a.filePath);
  const signed = paths.length ? await getSignedUrls(paths) : {};

  return (
    <PageShell title={article.title} subtitle={article.articleCode}>
      <KbViewTracker articleId={article.id} />
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <BackLink href="/kb" label="กลับ" />
          <KbDetailActions articleId={article.id} />
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary">{article.kbCategory?.name ?? "ทั่วไป"}</p>
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-foreground">{article.title}</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {article.articleCode} · โดย {article.createdByEmail ?? "-"} · แก้ไขล่าสุด {formatDate(article.updatedAt)} · {article.viewCount.toLocaleString()} views · v{article.version}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card className="space-y-4 p-5">
            {article.summary && <p className="text-sm text-muted-foreground">{article.summary}</p>}
            <MarkdownView content={article.contentMd} />
            <KbAttachmentGrid attachments={article.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null }))} />
            <KbTagChips tags={tagNames} />
          </Card>

          <div className="space-y-5">
            <KbStatusPanel id={article.id} published={article.published} />

            <Card className="space-y-2 p-5 text-sm">
              <CardTitle className="text-sm">ข้อมูลบทความ</CardTitle>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between"><span className="text-muted-foreground">ผู้เขียน</span><span className="text-foreground">{article.createdByEmail ?? "-"}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">แก้ไขล่าสุดโดย</span><span className="text-foreground">{article.updatedByEmail ?? "-"}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">หมวด</span><span className="text-foreground">{article.kbCategory?.name ?? "ทั่วไป"}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">กลุ่มผู้อ่าน</span><span className="text-foreground">ทุกคน</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">สร้างเมื่อ</span><span className="text-foreground">{formatDate(article.createdAt)}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">แก้ไขล่าสุด</span><span className="text-foreground">{formatDate(article.updatedAt)}</span></div>
              </div>
            </Card>
          </div>
        </div>
    </PageShell>
  );
}
