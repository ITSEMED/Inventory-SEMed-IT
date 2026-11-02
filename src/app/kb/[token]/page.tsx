import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import Link from "next/link";
import { BookOpen, ChevronRight, ExternalLink, FileText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { formatDate } from "@/lib/utils";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { NxMarkdown } from "@/components/kb/nx-markdown";
import { KbFeedbackWidget } from "@/components/kb/kb-feedback-widget";
import { KbPublicEmpty, KbPublicNav } from "@/components/kb/kb-public-nav";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "คลังความรู้ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "เอกสารวิธีแก้ปัญหาที่เจอบ่อยของอุปกรณ์รุ่นนี้",
};

/**
 * บทความคลังความรู้ที่เปิดจาก QR บนตัวเครื่อง — ธีม nx · ตัวย่อ nxkp- (CSS ท้าย components/public/nx-public.css)
 * แบบ: docs/mockups/public-rest-nx-minimal.html "คู่มือหน้าเครื่อง" (ผู้ใช้เลือกแบบ A 2569-10-07)
 * ลำดับ: ชื่อเรื่อง → คู่มือ PDF → เนื้อหา → รูปประกอบ → แก้ได้ไหม → เอกสารอื่นของหมวด
 */
export default async function KbPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // สาธารณะ ไม่ล็อกอิน — select เฉพาะฟิลด์ที่หน้าจอใช้จริง (เหมือน /track/[token])
  // ห้าม include createdByEmail ให้ client component เห็น
  const article = token.length === 8
    ? await prisma.kbArticle.findUnique({
        where: { publicToken: token, published: true, deletedAt: null },
        select: {
          articleCode: true, title: true, summary: true, contentMd: true, updatedAt: true,
          helpfulCount: true, notHelpfulCount: true,
          attachments: { orderBy: { createdAt: "asc" }, select: { id: true, filePath: true, fileName: true, contentType: true } },
          tags: { select: { tag: { select: { name: true } } } },
          kbCategory: {
            select: { name: true, code: true, _count: { select: { articles: { where: { published: true, deletedAt: null } } } } },
          },
        },
      })
    : null;

  if (!article) {
    return (
      <PublicShell width="md">
        <KbPublicNav />
        <KbPublicEmpty title="ไม่พบเอกสารนี้" body="เอกสารอาจถูกลบ หรือยังไม่ได้เผยแพร่" />
        <PublicFooter />
      </PublicShell>
    );
  }

  const paths = article.attachments.map((a) => a.filePath);
  const signed = paths.length ? await getSignedUrls(paths) : {};
  const files = article.attachments
    .map((a) => ({ id: a.id, fileName: a.fileName, isPdf: a.contentType === "application/pdf", url: signed[a.filePath] ?? null }))
    .filter((a): a is typeof a & { url: string } => a.url != null);
  const pdfs = files.filter((a) => a.isPdf);
  const pics = files.filter((a) => !a.isPdf);

  // นับ view count แบบ fire-and-forget — ไม่ await กันหน้าโหลดช้าเพราะรอเขียน DB
  void prisma.kbArticle.update({ where: { publicToken: token }, data: { viewCount: { increment: 1 } } }).catch(() => {});

  // หมวดที่มีรหัส QR และมีเอกสารมากกว่า 1 เรื่อง = มีหน้าเลือกเอกสารให้กลับไป
  const cat = article.kbCategory;
  const others = cat?.code ? cat._count.articles - 1 : 0;
  const catHref = cat?.code && others > 0 ? `/kb/category/${cat.code}` : null;
  const tags = article.tags.map((t) => t.tag.name);

  return (
    <PublicShell width="2xl">
      {catHref && cat ? <KbPublicNav backHref={catHref} backLabel={cat.name} /> : <KbPublicNav />}

      <header className="nxtk-top">
        <span className="nxtk-kind">
          <i><BookOpen strokeWidth={1.9} aria-hidden="true" /></i>
          คลังความรู้ IT{cat ? ` · ${cat.name}` : ""}
        </span>
        <h1>{article.title}</h1>
        {article.summary && <p>{article.summary}</p>}
        <span className="nxkp-meta">{article.articleCode} · ปรับปรุง {formatDate(article.updatedAt)}</span>
      </header>

      {pdfs.length > 0 && (
        <section className="nxtk-sec">
          <h2>คู่มือ</h2>
          <ul className="nxkp-files">
            {pdfs.map((a) => (
              <li key={a.id}>
                <a className="nxkp-file" href={a.url} target="_blank" rel="noopener noreferrer">
                  <i><FileText strokeWidth={1.8} aria-hidden="true" /></i>
                  <span>
                    <b>{a.fileName ?? "คู่มือ PDF"}</b>
                    <small>PDF · เปิดในแท็บใหม่</small>
                  </span>
                  <ExternalLink aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <article className="nxsf-panel">
        <NxMarkdown content={article.contentMd} />
      </article>

      {pics.length > 0 && (
        <section className="nxtk-sec">
          <h2>รูปประกอบ {pics.length} รูป</h2>
          <ul className="nxkp-pics">
            {pics.map((a, i) => (
              <li key={a.id}>
                <ImagePopupLink href={a.url} images={viewerImages(pics)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={a.url} alt={a.fileName ?? `รูปประกอบ ${i + 1}`} loading="lazy" />
                </ImagePopupLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <KbFeedbackWidget
        publicToken={token} articleCode={article.articleCode}
        helpfulCount={article.helpfulCount} notHelpfulCount={article.notHelpfulCount}
      />

      {catHref && cat && (
        <ul className="nxkp-rows">
          <li>
            <Link className="nxkp-row" href={catHref}>
              <span>
                <b>เอกสารอื่นของ{cat.name}</b>
                <small>อีก {others} เรื่อง</small>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
        </ul>
      )}

      {tags.length > 0 && (
        <div className="nxtk-tags nxkp-tags">
          {tags.map((t) => <span key={t}>{t}</span>)}
        </div>
      )}

      <PublicFooter />
    </PublicShell>
  );
}
