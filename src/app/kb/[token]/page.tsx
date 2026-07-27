import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { BookOpen, SearchX, FileText } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { MarkdownView } from "@/components/kb/markdown-view";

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
          attachments: { orderBy: { createdAt: "asc" }, select: { id: true, filePath: true, fileName: true, contentType: true, kind: true } },
        },
      })
    : null;

  const paths = article?.attachments.map((a) => a.filePath) ?? [];
  const signed = paths.length ? await getSignedUrls(paths) : {};

  return (
    <div className="relative flex min-h-screen justify-center overflow-hidden bg-background px-4 py-10">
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

              {article.attachments.length > 0 && (
                <div className="mt-6 border-t border-border pt-4">
                  <p className="mb-2 text-xs font-semibold text-foreground">ไฟล์แนบ</p>
                  <div className="flex flex-wrap gap-2">
                    {article.attachments.map((a) => {
                      const url = signed[a.filePath];
                      const isPdf = a.contentType === "application/pdf";
                      if (!url) return null;
                      return (
                        <a key={a.id} href={url} target="_blank" rel="noopener noreferrer"
                          className="flex h-20 w-20 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-border bg-muted text-muted-foreground transition-colors hover:border-primary/40">
                          {isPdf ? (
                            <><FileText className="h-5 w-5" aria-hidden="true" /><span className="text-2xs">คู่มือ PDF</span></>
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={url} alt={a.fileName ?? "รูปประกอบ"} className="h-full w-full object-cover" />
                          )}
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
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
