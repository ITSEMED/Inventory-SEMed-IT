"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { BookOpen, Search, Eye, Plus, Pencil, Wrench, Wifi, ShieldCheck, Printer, KeyRound, FileText, Sparkles, ThumbsUp, ThumbsDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { type KbArticleDetail } from "./kb-article-form";
import { QrButton } from "./qr-button";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-kb.css";

export type KbArticleCard = KbArticleDetail & { articleCode: string; kbCategoryName: string | null; viewCount: number; helpfulCount: number; notHelpfulCount: number };
export type KbCategoryOpt = { id: number; name: string; code: string | null; count: number };

// เดาไอคอนจากคำในชื่อหมวด — ไม่มีฟิลด์ไอคอนจริงใน DB นี้แค่ตกแต่งให้ตรงธีมของแต่ละหมวดคร่าวๆ
function categoryIcon(name: string): LucideIcon {
  const n = name.toLowerCase();
  if (n.includes("แก้ปัญหา")) return Wrench;
  if (n.includes("เครือข่าย") || n.includes("อินเทอร์เน็ต") || n.includes("wifi") || n.includes("wi-fi")) return Wifi;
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

type StatusFilter = "all" | "published" | "draft";
const STATUS_OPTIONS: readonly { key: StatusFilter; label: string }[] = [
  { key: "all", label: "ทุกสถานะ" }, { key: "published", label: "เผยแพร่แล้ว" }, { key: "draft", label: "ร่าง" },
];

/**
 * หน้ารายการคลังความรู้ในธีม nx — แถวละเรื่อง กดทั้งแถวเปิดอ่าน (docs/mockups/kb-nx-minimal.html แบบ A)
 */
export function KbList({
  articles, categories, topViewed, publicBaseUrl,
}: {
  articles: KbArticleCard[];
  categories: KbCategoryOpt[];
  topViewed: KbArticleCard[];
  publicBaseUrl: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [categoryFilter, setCategoryFilter] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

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
      .filter((a) => !categoryFilter || a.kbCategoryId === categoryFilter)
      .filter((a) => statusFilter === "all" || (statusFilter === "published" ? a.published : !a.published));
  }, [articles, query, categoryFilter, statusFilter]);

  const publishedCount = articles.filter((a) => a.published).length;
  const totalViews = articles.reduce((s, a) => s + a.viewCount, 0);
  const base = publicBaseUrl;

  return (
    <div className="nxr nxk">
      <div className="nxr-wrap nx-enter">
        <div className="nxr-sum">
          <div className="nxr-hero">
            <b>{publishedCount}</b>
            <div>
              <strong>เอกสารที่เผยแพร่</strong>
              <span>อ่านรวม {totalViews.toLocaleString()} ครั้ง · ร่าง {articles.length - publishedCount} · {categories.length} หมวด</span>
            </div>
          </div>
          <div className="nxk-tools">
            <label className="nxk-search">
              <span className="nx-sr">ค้นหาเอกสาร</span>
              <Search aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อเรื่อง สรุปย่อ" />
            </label>
            <Link href="/kb/grill-with-docs" className="nxr-chip nxk-chip"><Sparkles aria-hidden="true" />สร้างจากคู่มือ (AI)</Link>
            <Link href="/kb/new" className="nxr-btn pri nxk-new"><Plus aria-hidden="true" />เพิ่มเอกสาร</Link>
          </div>
        </div>

        <div className="nxk-bar">
          <div className="nxk-cats" role="group" aria-label="หมวด">
            <button type="button" className="nxr-chip nxk-chip" aria-pressed={categoryFilter === 0} onClick={() => setCategoryFilter(0)}>ทั้งหมด<i>{articles.length}</i></button>
            {categories.map((c) => (
              <button key={c.id} type="button" className="nxr-chip nxk-chip" aria-pressed={categoryFilter === c.id} onClick={() => setCategoryFilter(c.id)}>{c.name}<i>{c.count}</i></button>
            ))}
          </div>
          <div className="nx-seg" role="group" aria-label="สถานะ">
            {STATUS_OPTIONS.map((o) => (
              <button key={o.key} type="button" aria-pressed={statusFilter === o.key} onClick={() => setStatusFilter(o.key)}>{o.label}</button>
            ))}
          </div>
        </div>

        <div className="nxk-grid">
          {filtered.length > 0 ? (
            <ul className="nxk-list">
              {filtered.map((a) => {
                const Icon = categoryIcon(a.kbCategoryName ?? "");
                const publicUrl = `${base}/kb/${a.publicToken}`;
                return (
                  <li key={a.id} className="nxk-row" onClick={() => router.push(`/kb/article/${a.id}`)}>
                    <span className="nxk-ic"><Icon aria-hidden="true" /></span>
                    <div className="nxk-main">
                      <h3><Link href={`/kb/article/${a.id}`} onClick={(e) => e.stopPropagation()}>{a.title}</Link></h3>
                      <div className="nxk-meta">
                        <code translate="no">{a.articleCode}</code>
                        <span className="nxr-tag">{a.kbCategoryName ?? "ทั่วไป / ไม่ระบุหมวด"}</span>
                        {!a.published && <span className="nxr-tag sig" style={{ "--c": "var(--nx-warn)" } as CSSProperties}>ร่าง</span>}
                        {a.attachments.length > 0 && <span>{a.attachments.length} ไฟล์แนบ</span>}
                      </div>
                      {a.summary && <p>{a.summary}</p>}
                    </div>
                    <div className="nxk-side" onClick={(e) => e.stopPropagation()}>
                      <div className="nxk-stats">
                        <span><Eye aria-hidden="true" />{a.viewCount.toLocaleString()} อ่าน</span>
                        <span><ThumbsUp aria-hidden="true" />{a.helpfulCount} · <ThumbsDown aria-hidden="true" />{a.notHelpfulCount}</span>
                      </div>
                      <div className="nxk-acts">
                        <QrButton nx url={publicUrl} title={a.title} label="QR" />
                        <Link href={`/kb/edit/${a.id}`} className="nxr-btn" aria-label={`แก้ไข ${a.title}`}><Pencil aria-hidden="true" />แก้ไข</Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="nx-card nxk-empty">
              {articles.length === 0
                ? "ยังไม่มีเอกสาร สร้างเอกสารตามรุ่นเครื่อง แล้วปริ้น QR ไปแปะที่เครื่องนั้นๆ ได้เลย"
                : "ไม่พบเอกสารที่ตรงกับเงื่อนไข"}
            </div>
          )}

          <section className={cn("nx-card nxk-card")} aria-labelledby="nxk-top-h">
            <h2 id="nxk-top-h">อ่านมากที่สุด</h2>
            {topViewed.length > 0 ? (
              <ol className="nxk-rank">
                {topViewed.map((a, i) => (
                  <li key={a.id} onClick={() => router.push(`/kb/article/${a.id}`)}>
                    <i>{i + 1}</i>
                    <b><Link href={`/kb/article/${a.id}`} onClick={(e) => e.stopPropagation()}>{a.title}</Link></b>
                    <em>{a.viewCount.toLocaleString()}</em>
                  </li>
                ))}
              </ol>
            ) : <p className="nx-note">ยังไม่มีเอกสาร</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
