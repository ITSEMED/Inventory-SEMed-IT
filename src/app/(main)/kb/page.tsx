import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { BookOpen } from "lucide-react";
import { getSignedUrls } from "@/lib/media";
import { KbEditorDialog } from "@/components/kb/kb-editor-dialog";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

export default async function KbListPage() {
  const articles = await prisma.kbArticle.findMany({
    where: { deletedAt: null },
    include: { attachments: { orderBy: { createdAt: "desc" } } },
    orderBy: { updatedAt: "desc" },
  });

  const allPaths = articles.flatMap((a) => a.attachments.map((x) => x.filePath));
  const signed = allPaths.length ? await getSignedUrls(allPaths) : {};
  const base = siteUrl();

  return (
    <div className="flex flex-col">
      <TopBar title="คลังความรู้ (KEDB)" subtitle="เอกสารวิธีแก้ปัญหาต่อรุ่นอุปกรณ์ — ปริ้น QR ไปแปะเครื่องได้ทันที ไม่ต้องล็อกอินสแกน" />
      <div className="flex-1 space-y-4 p-6">
        <div className="flex justify-end"><KbEditorDialog publicBaseUrl={base} /></div>
        {articles.length === 0 ? (
          <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
              <BookOpen className="h-6 w-6 text-primary" />
            </div>
            <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีเอกสาร</p>
            <p className="max-w-md text-xs text-muted-foreground">สร้างเอกสารตามรุ่นเครื่อง แล้วปริ้น QR ไปแปะที่เครื่องนั้นๆ ได้เลย</p>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((a) => (
              <Card key={a.id} className="flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 flex-1 truncate font-manrope text-sm font-semibold text-foreground">{a.title}</h3>
                  {!a.published && <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-2xs font-medium text-amber-500">ร่าง</span>}
                </div>
                {a.summary && <p className="line-clamp-2 text-xs text-muted-foreground">{a.summary}</p>}
                <p className="text-2xs text-muted-foreground">{a.attachments.length} ไฟล์แนบ</p>
                <div className="mt-auto pt-2">
                  <KbEditorDialog
                    publicBaseUrl={base}
                    triggerVariant="outline"
                    article={{
                      id: a.id, publicToken: a.publicToken, title: a.title, summary: a.summary, contentMd: a.contentMd, published: a.published,
                      attachments: a.attachments.map((x) => ({ id: x.id, fileName: x.fileName, contentType: x.contentType, url: signed[x.filePath] ?? null })),
                    }}
                  />
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
