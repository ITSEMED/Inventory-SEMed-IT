"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { BookOpen, Search, Eye, TrendingUp, FolderOpen, Plus, Pencil, Wrench, Wifi, ShieldCheck, Printer, KeyRound, FileText, Sparkles, type LucideIcon } from "lucide-react";
import { type KbArticleDetail } from "./kb-article-form";
import { QrButton } from "./qr-button";

export type KbArticleCard = KbArticleDetail & { articleCode: string; kbCategoryName: string | null; viewCount: number };
export type KbCategoryOpt = { id: number; name: string; code: string | null; count: number };

// เดาไอคอนจากคำในชื่อหมวด — ไม่มีฟิลด์ไอคอนจริงใน DB นี้แค่ตกแต่งให้ตรงธีมของแต่ละหมวดคร่าวๆ
function categoryIcon(name: string): LucideIcon {
  const n = name.toLowerCase();
  if (n.includes("แก้ปัญหา")) return Wrench;
  if (n.includes("เครือข่าย") || n.includes("อินเทอร์เน็ต") || n.includes("wifi")) return Wifi;
  if (n.includes("มั่นคง") || n.includes("ปลอดภัย")) return ShieldCheck;
  if (n.includes("เครื่องพิมพ์") || n.includes("สแกน")) return Printer;
  if (n.includes("บัญชี") || n.includes("สิทธิ์")) return KeyRound;
  if (n.includes("นโยบาย") || n.includes("ระเบียบ")) return FileText;
  return BookOpen;
}

function matches(article: KbArticleCard, q: string): boolean {
  if (!q) return true;
  const hay = `${article.title} ${article.summary ?? ""}`.toLowerCase();
  return hay.includes(q);
}

export function KbList({
  articles, categories, topViewed, publicBaseUrl,
}: {
  articles: KbArticleCard[];
  categories: KbCategoryOpt[];
  topViewed: KbArticleCard[];
  publicBaseUrl: string;
}) {
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");

  // กรองทำฝั่ง client ล้วน ๆ จาก articles ที่โหลดมาเป็น props ครบแล้ว — sync คำค้นลง URL แค่ให้
  // แชร์ลิงก์/deep-link ได้ ไม่ต้องขอข้อมูลใหม่ ใช้ history.replaceState ตรงๆ แทน router.replace() ของ
  // Next (หน้า /kb เป็น force-dynamic — router.replace ทุกครั้งที่พิมพ์ค้นหาจะสั่ง re-fetch ทั้งหน้าจาก
  // เซิร์ฟเวอร์ใหม่หมดโดยไม่จำเป็นเลย)
  useEffect(() => {
    const t = setTimeout(() => {
      const qs = query ? `?q=${encodeURIComponent(query)}` : "";
      window.history.replaceState(null, "", `/kb${qs}`);
    }, 400);
    return () => clearTimeout(t);
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return articles
      .filter((a) => matches(a, q))
      .filter((a) => !categoryFilter || String(a.kbCategoryId ?? "") === categoryFilter)
      .filter((a) => statusFilter === "all" || (statusFilter === "published" ? a.published : !a.published));
  }, [articles, query, categoryFilter, statusFilter]);

  // จัดกลุ่มตามหมวด (คงพฤติกรรมเดิม — ไว้โชว์ปุ่ม QR ต่อหมวดถ้าหมวดนั้นมีเอกสารเผยแพร่ ≥2 เรื่อง)
  const groups = useMemo(() => {
    const byId = new Map<number, KbArticleCard[]>();
    const uncategorized: KbArticleCard[] = [];
    for (const a of filtered) {
      if (a.kbCategoryId == null) { uncategorized.push(a); continue; }
      const list = byId.get(a.kbCategoryId) ?? [];
      list.push(a);
      byId.set(a.kbCategoryId, list);
    }
    const result = categories
      .filter((c) => byId.has(c.id))
      .map((c) => ({ id: c.id as number | null, name: c.name, code: c.code, articles: byId.get(c.id)! }));
    if (uncategorized.length > 0) result.push({ id: null, name: "ทั่วไป / ไม่ระบุหมวด", code: null, articles: uncategorized });
    return result;
  }, [filtered, categories]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อเรื่อง/สรุปย่อ" className="pl-9" />
            </div>
            <div className="w-44">
              <Select aria-label="หมวด" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                <option value="">ทุกหมวด</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div className="w-36">
              <Select aria-label="สถานะ" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}>
                <option value="all">ทุกสถานะ</option>
                <option value="published">เผยแพร่แล้ว</option>
                <option value="draft">ร่าง</option>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link href="/kb/grill-with-docs"><Sparkles className="h-3.5 w-3.5" /> สร้างจากคู่มือ (AI)</Link>
            </Button>
            <Button asChild variant="primary" size="sm" className="gap-1.5 text-xs">
              <Link href="/kb/new"><Plus className="h-3.5 w-3.5" /> เพิ่มเอกสาร</Link>
            </Button>
          </div>
        </div>

        {articles.length === 0 ? (
          <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
              <BookOpen className="h-6 w-6 text-primary" />
            </div>
            <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีเอกสาร</p>
            <p className="max-w-md text-xs text-muted-foreground">สร้างเอกสารตามรุ่นเครื่อง แล้วปริ้น QR ไปแปะที่เครื่องนั้นๆ ได้เลย</p>
          </Card>
        ) : groups.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            ไม่พบเอกสารที่ตรงกับเงื่อนไข
          </p>
        ) : (
          groups.map((group) => {
            const publishedCount = group.articles.filter((a) => a.published).length;
            const showCategoryQr = group.code != null && publishedCount >= 2;
            const categoryUrl = group.code != null ? `${publicBaseUrl}/kb/category/${group.code}` : "";
            const CategoryIcon = categoryIcon(group.name);

            return (
              <div key={group.id ?? "__none__"} className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                  <h2 className="font-manrope text-sm font-semibold text-foreground">
                    {group.name} <span className="ml-1 font-normal text-muted-foreground">({group.articles.length})</span>
                  </h2>
                  {showCategoryQr && categoryUrl && <QrButton url={categoryUrl} title={`หมวด ${group.name}`} />}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.articles.map((a) => {
                    const publicUrl = `${publicBaseUrl}/kb/${a.publicToken}`;
                    return (
                      <Card key={a.id} className="flex flex-col gap-2 p-4">
                        <div className="flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wide text-primary">
                          <CategoryIcon className="h-3 w-3" aria-hidden="true" /> {group.name}
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <Link href={`/kb/article/${a.id}`} className="min-w-0 flex-1 truncate font-manrope text-sm font-semibold text-foreground hover:text-primary hover:underline">
                            {a.title}
                          </Link>
                          {!a.published && <span className="shrink-0 rounded-full border border-warm/30 bg-warm/10 px-2 py-0.5 text-2xs font-medium text-warm">ร่าง</span>}
                        </div>
                        <p className="font-mono text-2xs text-muted-foreground">{a.articleCode}</p>
                        {a.summary && <p className="line-clamp-2 text-xs text-muted-foreground">{a.summary}</p>}
                        <p className="flex items-center gap-2 text-2xs text-muted-foreground">
                          <span>{a.attachments.length} ไฟล์แนบ</span>
                          <span className="inline-flex items-center gap-0.5"><Eye className="h-3 w-3" /> {a.viewCount.toLocaleString()}</span>
                        </p>
                        <div className="mt-auto flex items-center gap-1.5 pt-2">
                          <QrButton url={publicUrl} title={a.title} />
                          <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
                            <Link href={`/kb/edit/${a.id}`}><Pencil className="h-3.5 w-3.5" /> แก้ไข</Link>
                          </Button>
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

      <div className="space-y-5">
        <Card className="space-y-2 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground"><FolderOpen className="h-3.5 w-3.5 text-primary" /> หมวดหมู่</p>
          <button
            type="button"
            onClick={() => setCategoryFilter("")}
            className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${categoryFilter === "" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-foreground/[0.04]"}`}
          >
            ทั้งหมด <span className="tabular-nums">{articles.length}</span>
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryFilter(String(c.id))}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${categoryFilter === String(c.id) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-foreground/[0.04]"}`}
            >
              <span className="truncate">{c.name}</span> <span className="shrink-0 tabular-nums">{c.count}</span>
            </button>
          ))}
        </Card>

        {topViewed.length > 0 && (
          <Card className="space-y-2 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground"><TrendingUp className="h-3.5 w-3.5 text-primary" /> อ่านมากที่สุด</p>
            <ol className="space-y-1.5">
              {topViewed.map((a, i) => (
                <li key={a.id}>
                  <Link href={`/kb/article/${a.id}`} className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
                    <span className="w-4 shrink-0 text-2xs text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{a.title}</span>
                    <span className="shrink-0 tabular-nums text-2xs">{a.viewCount.toLocaleString()}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </Card>
        )}
      </div>
    </div>
  );
}
