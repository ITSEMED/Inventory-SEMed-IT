import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { BookOpen, SearchX } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { MarkdownView } from "@/components/kb/markdown-view";
import { KbAttachmentGrid } from "@/components/kb/kb-attachment-grid";
import { KbTagChips } from "@/components/kb/kb-tag-chips";
import { KbFeedbackWidget } from "@/components/kb/kb-feedback-widget";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "คลังความรู้ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "เอกสารวิธีแก้ปัญหาที่เจอบ่อยของอุปกรณ์รุ่นนี้",
};

export default async function KbPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // สาธารณะ ไม่ล็อกอิน — select เฉพาะฟิลด์ที่หน้าจอใช้จริง (เหมือน /track/[token])
  // ห้าม include createdByEmail ให้ client component เห็น
  const article = token.length === 8
    ? await prisma.kbArticle.findUnique({
        where: { publicToken: token, published: true, deletedAt: null },
        select: {
          title: true, summary: true, contentMd: true, updatedAt: true,
          helpfulCount: true, notHelpfulCount: true,
          attachments: { orderBy: { createdAt: "asc" }, select: { id: true, filePath: true, fileName: true, contentType: true, kind: true } },
          tags: { select: { tag: { select: { name: true } } } },
        },
      })
    : null;

  const paths = article?.attachments.map((a) => a.filePath) ?? [];
  const signed = paths.length ? await getSignedUrls(paths) : {};

  // นับ view count แบบ fire-and-forget — ไม่ await กันหน้าโหลดช้าเพราะรอเขียน DB
  if (article) {
    void prisma.kbArticle.update({ where: { publicToken: token }, data: { viewCount: { increment: 1 } } }).catch(() => {});
  }

  return (
    <div className="relative flex min-h-screen min-h-dvh justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-2xl">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <BookOpen className="relative z-10 h-7 w-7 text-primary" />
          </div>
          <p className="text-xs tracking-wide text-muted-foreground">คลังความรู้ IT · โรงพยาบาลซีเมดลีฟวิ่งแคร์</p>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          {article ? (
            <>
              <h1 className="font-manrope text-xl font-bold tracking-tight text-display">{article.title}</h1>
              {article.summary && <p className="mt-1 text-sm text-muted-foreground">{article.summary}</p>}
              <div className="mt-5"><MarkdownView content={article.contentMd} /></div>

              <div className="mt-6">
                <KbAttachmentGrid attachments={article.attachments.map((a) => ({ id: a.id, fileName: a.fileName, contentType: a.contentType, url: signed[a.filePath] ?? null }))} />
              </div>

              <div className="mt-6 space-y-4">
                <KbTagChips tags={article.tags.map((t) => t.tag.name)} />
                <KbFeedbackWidget publicToken={token} helpfulCount={article.helpfulCount} notHelpfulCount={article.notHelpfulCount} />
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบเอกสารนี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">เอกสารอาจถูกลบ หรือยังไม่ได้เผยแพร่</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
