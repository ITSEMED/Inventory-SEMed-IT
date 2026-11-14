"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Copy, FileText, Pencil, Printer, Tag } from "lucide-react";
import { formatDate } from "@/lib/utils";
import { setKbArticleStatus } from "@/lib/actions/kb";
import { NxMarkdown } from "./nx-markdown";
import { QrButton } from "./qr-button";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-kb.css";

export type KbArticleViewData = {
  id: number; publicToken: string; articleCode: string; title: string; summary: string | null; contentMd: string;
  published: boolean; version: number; viewCount: number; helpfulCount: number; notHelpfulCount: number;
  createdByEmail: string | null; updatedByEmail: string | null; createdAt: string; updatedAt: string; categoryName: string | null;
};
export type KbFileView = { id: number; fileName: string | null; contentType: string | null; url: string | null };

/** origin ของเว็บ: ใช้ค่าจาก env ก่อน ไม่ตั้งไว้ใช้ origin ของเบราว์เซอร์ (อ่านด้วย useSyncExternalStore กัน hydration mismatch) */
function useOrigin(base: string): string {
  return useSyncExternalStore(() => () => {}, () => base || window.location.origin, () => base);
}

/**
 * หน้าอ่านบทความฝั่งเจ้าหน้าที่ในธีม nx (docs/mockups/kb-nx-minimal.html แบบ A) — เนื้อหา Markdown ซ้าย
 * สถานะเผยแพร่/ลิงก์สาธารณะ+QR/ข้อมูลบทความขวา · หน้าสาธารณะ /kb/[token] ยังเป็นหน้าเดิมแยกต่างหาก
 */
export function KbArticleView({ article, files, tags, publicBaseUrl }: {
  article: KbArticleViewData; files: KbFileView[]; tags: string[]; publicBaseUrl: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyTo, setBusyTo] = useState<boolean | null>(null);
  const origin = useOrigin(publicBaseUrl);
  const publicUrl = `${origin}/kb/${article.publicToken}`;
  const category = article.categoryName ?? "ทั่วไป";

  function setPublished(next: boolean) {
    if (next === article.published || pending) return;
    setBusyTo(next);
    start(async () => {
      const r = await setKbArticleStatus(article.id, next);
      if (!r.success) toast.error(r.error ?? "เปลี่ยนสถานะไม่สำเร็จ ลองใหม่อีกครั้ง");
      else { toast.success(next ? "เผยแพร่แล้ว" : "เปลี่ยนเป็นร่างแล้ว"); router.refresh(); }
      setBusyTo(null);
    });
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(publicUrl); toast.success("คัดลอกลิงก์แล้ว"); }
    catch { /* เบราว์เซอร์ไม่ให้คัดลอก — ผู้ใช้ยังเลือกข้อความลิงก์คัดลอกเองได้ */ }
  }

  const shown = busyTo ?? article.published;

  return (
    <div className="nxr nxk">
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead nxk-noprint">
          <Link href="/kb" className="nxr-link"><ArrowLeft aria-hidden="true" />กลับคลังความรู้</Link>
          <span className="no" translate="no">{article.articleCode}</span>
          <div className="nxp-heads">
            <Link href={`/kb/edit/${article.id}`} className="nxr-link"><Pencil aria-hidden="true" /><span>แก้ไข</span></Link>
            <button type="button" className="nxr-link" onClick={() => window.print()}><Printer aria-hidden="true" /><span>พิมพ์</span></button>
          </div>
        </div>

        <div className="nxr-title">
          <small>{category}</small>
          <h1>{article.title}</h1>
          <div>
            <span className="nxr-st" style={{ "--c": article.published ? "var(--nx-ok)" : "var(--nx-warn)" } as CSSProperties}>
              <span className="nxr-dot" aria-hidden="true" />{article.published ? "เผยแพร่แล้ว" : "ร่าง"}
            </span>
            <span className="nxr-tag strong">v{article.version}</span>
          </div>
        </div>

        <dl className="nxr-info">
          <div><dt>ผู้เขียน</dt><dd>{article.createdByEmail ?? "-"}</dd></div>
          <div><dt>แก้ไขล่าสุด</dt><dd>{formatDate(article.updatedAt)}</dd></div>
          <div><dt>สร้างเมื่อ</dt><dd>{formatDate(article.createdAt)}</dd></div>
          <div><dt>อ่านแล้ว</dt><dd>{article.viewCount.toLocaleString()} ครั้ง</dd></div>
          <div><dt>มีประโยชน์</dt><dd>{article.helpfulCount} · ไม่ช่วย {article.notHelpfulCount}</dd></div>
        </dl>

        <div className="nxk-art">
          <article className="nx-card nxk-body">
            {article.summary && <p className="nxk-lead">{article.summary}</p>}
            <NxMarkdown content={article.contentMd} />
            {files.some((f) => f.url) && (
              <div className="nxk-files">
                {files.map((f) => {
                  if (!f.url) return null;
                  const isPdf = f.contentType === "application/pdf";
                  return (
                    <ImagePopupLink key={f.id} href={f.url} images={viewerImages(files)} className={isPdf ? "nxk-file" : "nxk-file img"} aria-label={f.fileName ?? (isPdf ? "คู่มือ PDF" : "รูปประกอบ")}>
                      {isPdf
                        ? <><FileText aria-hidden="true" /><span>คู่มือ PDF</span></>
                        // eslint-disable-next-line @next/next/no-img-element -- signed URL อายุสั้นจาก Storage ไม่ผ่าน next/image
                        : <img src={f.url} alt={f.fileName ?? "รูปประกอบ"} />}
                    </ImagePopupLink>
                  );
                })}
              </div>
            )}
            {tags.length > 0 && (
              <div className="nxk-tags">
                {tags.map((t) => <span key={t} className="nxr-tag"><Tag aria-hidden="true" />{t}</span>)}
              </div>
            )}
          </article>

          <div className="nxk-aside nxk-noprint">
            <section className="nx-card nxk-card">
              <h2>สถานะการเผยแพร่</h2>
              <div className="nxk-sw" role="group" aria-label="สถานะการเผยแพร่">
                <button type="button" aria-pressed={shown} disabled={pending} onClick={() => setPublished(true)}>เผยแพร่แล้ว</button>
                <button type="button" aria-pressed={!shown} disabled={pending} onClick={() => setPublished(false)}>ร่าง</button>
              </div>
              <p className="nx-note">{shown ? "ทุกคนที่สแกน QR เปิดอ่านได้โดยไม่ต้องล็อกอิน" : "ปิดอยู่ — สแกน QR จะขึ้น “ไม่พบเอกสาร”"}</p>
            </section>

            <section className="nx-card nxk-card">
              <h2>ลิงก์สาธารณะ</h2>
              <div className="nxk-share">
                <code translate="no">{publicUrl}</code>
                <QrButton nx url={publicUrl} title={article.title} />
                <small>สแกนแล้วเข้าหน้านี้ได้ทันที ปริ้นไปแปะที่เครื่องได้</small>
              </div>
              <button type="button" className="nxr-btn" onClick={copyLink}><Copy aria-hidden="true" />คัดลอกลิงก์</button>
            </section>

            <section className="nx-card nxk-card">
              <h2>ข้อมูลบทความ</h2>
              <dl className="nxr-kv">
                <div><dt>ผู้เขียน</dt><dd>{article.createdByEmail ?? "-"}</dd></div>
                <div><dt>แก้ไขล่าสุดโดย</dt><dd>{article.updatedByEmail ?? "-"}</dd></div>
                <div><dt>หมวด</dt><dd>{category}</dd></div>
                <div><dt>กลุ่มผู้อ่าน</dt><dd>ทุกคน</dd></div>
              </dl>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
