import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { formatDate } from "@/lib/utils";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MarkdownView } from "@/components/kb/markdown-view";
import { KbAttachmentGrid } from "@/components/kb/kb-attachment-grid";
import { KbDetailActions } from "@/components/kb/kb-detail-actions";
import { KbViewTracker } from "@/components/kb/kb-view-tracker";

export const dynamic = "force-dynamic";

export default async function KbDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const articleId = Number(id);
  if (!Number.isFinite(articleId)) notFound();

  const [article, categories] = await Promise.all([
    prisma.kbArticle.findUnique({
      where: { id: articleId },
      include: { kbCategory: { select: { id: true, name: true } }, attachments: { orderBy: { createdAt: "asc" } } },
    }),
    prisma.kbCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  if (!article || article.deletedAt) notFound();

  const paths = article.attachments.map((a) => a.filePath);
  const signed = paths.length ? await getSignedUrls(paths) : {};

  return (
    <div className="flex flex-col">
      <KbViewTracker articleId={article.id} />
      <div className="flex-1 space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href="/kb" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
            ← กลับ
          </Link>
          <KbDetailActions
            article={{
              id: article.id, publicToken: article.publicToken, title: article.title, summary: article.summary,
              contentMd: article.contentMd, published: article.published, kbCategoryId: article.kbCategoryId,
              attachments: article.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null })),
            }}
            categories={categories.map((c) => ({ id: c.id, nameTh: c.name }))}
          />
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary">{article.kbCategory?.name ?? "ทั่วไป"}</p>
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-foreground">{article.title}</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {article.articleCode} · โดย {article.createdByEmail ?? "-"} · แก้ไขล่าสุด {formatDate(article.updatedAt)} · {article.viewCount.toLocaleString()} views · v{article.version}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
          <Card className="space-y-4 p-5">
            {article.summary && <p className="text-sm text-muted-foreground">{article.summary}</p>}
            <MarkdownView content={article.contentMd} />
            <KbAttachmentGrid attachments={article.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null }))} />
          </Card>

          <div className="space-y-5">
            <Card className="space-y-2 p-5">
              <CardTitle className="text-sm">สถานะการเผยแพร่</CardTitle>
              <Badge variant={article.published ? "active" : "repair"}>{article.published ? "เผยแพร่แล้ว" : "ร่าง"}</Badge>
            </Card>

            <Card className="space-y-2 p-5 text-xs">
              <CardTitle className="text-sm">ข้อมูลบทความ</CardTitle>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between"><span className="text-muted-foreground">ผู้เขียน</span><span className="text-foreground">{article.createdByEmail ?? "-"}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">แก้ไขล่าสุดโดย</span><span className="text-foreground">{article.updatedByEmail ?? "-"}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">หมวด</span><span className="text-foreground">{article.kbCategory?.name ?? "ทั่วไป"}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">สร้างเมื่อ</span><span className="text-foreground">{formatDate(article.createdAt)}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">แก้ไขล่าสุด</span><span className="text-foreground">{formatDate(article.updatedAt)}</span></div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
