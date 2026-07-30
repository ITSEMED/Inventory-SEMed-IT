import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { BookOpen, SearchX, ChevronRight } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "คลังความรู้ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "เลือกเอกสารวิธีแก้ปัญหาของอุปกรณ์รุ่นนี้",
};

/**
 * หน้าเลือกเอกสาร — ใช้ตอนอุปกรณ์ชนิดเดียวกันมีมากกว่า 1 เอกสาร (เช่น "วิธีใช้งาน" กับ "วิธีแก้ปัญหา")
 * แอดมินปริ้น QR ของหมวดนี้แทน QR รายเอกสารเดียว — สแกนแล้วมาเลือกอีกทีที่นี่ ไม่ต้องแปะหลาย QR บนเครื่องเดียว
 */
export default async function KbCategoryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  const category = await prisma.assetCategory.findUnique({ where: { code }, select: { nameTh: true } });
  const articles = category
    ? await prisma.kbArticle.findMany({
        where: { category: { code }, published: true, deletedAt: null },
        select: { publicToken: true, title: true, summary: true },
        orderBy: { title: "asc" },
      })
    : [];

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
          {!category ? (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-destructive/25 bg-destructive/10">
                <SearchX className="h-8 w-8 text-destructive" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ไม่พบหมวดอุปกรณ์นี้</h2>
                <p className="mt-1 text-sm text-muted-foreground">QR อาจไม่ถูกต้อง หรือหมวดถูกลบไปแล้ว</p>
              </div>
            </div>
          ) : articles.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-muted/30">
                <BookOpen className="h-8 w-8 text-muted-foreground/50" />
              </div>
              <div>
                <h2 className="font-manrope text-lg font-semibold text-foreground">ยังไม่มีเอกสารในหมวด{category.nameTh}</h2>
                <p className="mt-1 text-sm text-muted-foreground">เอกสารอาจยังไม่ได้เผยแพร่</p>
              </div>
            </div>
          ) : (
            <>
              <h1 className="font-manrope text-xl font-bold tracking-tight text-display">{category.nameTh}</h1>
              <p className="mt-1 text-sm text-muted-foreground">เลือกเอกสารที่ต้องการ — {articles.length} เรื่อง</p>
              <div className="mt-5 space-y-2">
                {articles.map((a) => (
                  <Link
                    key={a.publicToken}
                    href={`/kb/${a.publicToken}`}
                    className="group flex items-center gap-3 rounded-xl border border-border bg-foreground/[0.02] p-4 transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">{a.title}</p>
                      {a.summary && <p className="mt-0.5 truncate text-xs text-muted-foreground">{a.summary}</p>}
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
