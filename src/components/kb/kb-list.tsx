"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BookOpen, Search } from "lucide-react";
import { KbEditorDialog, type KbArticleDetail, type KbCategoryOption } from "./kb-editor-dialog";
import { QrButton } from "./qr-button";

export type KbArticleCard = KbArticleDetail;

export type KbCategoryGroup = {
  /** null = ไม่ผูกหมวด (กลุ่ม "ทั่วไป / ไม่ระบุอุปกรณ์") */
  code: string | null;
  nameTh: string;
  articles: KbArticleCard[];
};

function matches(article: KbArticleCard, q: string): boolean {
  if (!q) return true;
  const hay = `${article.title} ${article.summary ?? ""}`.toLowerCase();
  return hay.includes(q);
}

export function KbList({
  groups, categories, publicBaseUrl,
}: {
  groups: KbCategoryGroup[];
  categories: KbCategoryOption[];
  publicBaseUrl: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // ค้นหาแบบ instant ในตัว state ก่อน แล้วค่อย sync ขึ้น URL แบบ debounce — กัน router.replace() รัวทุกตัวอักษรที่พิมพ์
  // (?q= ทำให้แชร์ลิงก์ค้นหา หรือกด back/forward แล้ว preserve คำค้นหาได้)
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  useEffect(() => {
    const t = setTimeout(() => {
      router.replace(query ? `/kb?q=${encodeURIComponent(query)}` : "/kb", { scroll: false });
    }, 400);
    return () => clearTimeout(t);
  }, [query, router]);

  const totalArticles = useMemo(() => groups.reduce((n, g) => n + g.articles.length, 0), [groups]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .map((g) => ({ ...g, articles: g.articles.filter((a) => matches(a, q)) }))
      .filter((g) => g.articles.length > 0);
  }, [groups, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาชื่อเรื่อง/สรุปย่อ"
            className="pl-9"
          />
        </div>
        <KbEditorDialog publicBaseUrl={publicBaseUrl} categories={categories} />
      </div>

      {totalArticles === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <BookOpen className="h-6 w-6 text-primary" />
          </div>
          <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีเอกสาร</p>
          <p className="max-w-md text-xs text-muted-foreground">สร้างเอกสารตามรุ่นเครื่อง แล้วปริ้น QR ไปแปะที่เครื่องนั้นๆ ได้เลย</p>
        </Card>
      ) : filteredGroups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          ไม่พบเอกสารที่ตรงกับ &ldquo;{query}&rdquo;
        </p>
      ) : (
        filteredGroups.map((group) => {
          const publishedCount = group.articles.filter((a) => a.published).length;
          const showCategoryQr = group.code != null && publishedCount >= 2;
          const categoryUrl = group.code != null ? `${publicBaseUrl}/kb/category/${group.code}` : "";

          return (
            <div key={group.code ?? "__none__"} className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <h2 className="font-manrope text-sm font-semibold text-foreground">
                  {group.nameTh} <span className="ml-1 font-normal text-muted-foreground">({group.articles.length})</span>
                </h2>
                {showCategoryQr && (
                  <QrButton url={categoryUrl} title={`หมวด ${group.nameTh}`} />
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.articles.map((a) => {
                  const publicUrl = `${publicBaseUrl}/kb/${a.publicToken}`;
                  return (
                    <Card key={a.id} className="flex flex-col gap-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="min-w-0 flex-1 truncate font-manrope text-sm font-semibold text-foreground">{a.title}</h3>
                        {!a.published && <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-2xs font-medium text-amber-500">ร่าง</span>}
                      </div>
                      {a.summary && <p className="line-clamp-2 text-xs text-muted-foreground">{a.summary}</p>}
                      <p className="text-2xs text-muted-foreground">{a.attachments.length} ไฟล์แนบ</p>
                      <div className="mt-auto flex items-center gap-1.5 pt-2">
                        <QrButton url={publicUrl} title={a.title} />
                        <KbEditorDialog
                          publicBaseUrl={publicBaseUrl}
                          categories={categories}
                          triggerVariant="outline"
                          article={a}
                        />
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
