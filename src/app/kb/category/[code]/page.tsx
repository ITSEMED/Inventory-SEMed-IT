import Link from "next/link";
import { BookOpen, ChevronRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { KbPublicEmpty, KbPublicNav } from "@/components/kb/kb-public-nav";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "คลังความรู้ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "เลือกเอกสารวิธีแก้ปัญหาของอุปกรณ์รุ่นนี้",
};

/** บรรทัดบอกว่าเรื่องนี้มีอะไรแนบ — "มีคู่มือ PDF · รูป 3 รูป" */
function attachmentNote(types: (string | null)[]): string | null {
  const pdf = types.some((t) => t === "application/pdf");
  const pics = types.filter((t) => t !== "application/pdf").length;
  const parts = [pdf ? "มีคู่มือ PDF" : null, pics > 0 ? `รูป ${pics} รูป` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/**
 * หน้าเลือกเอกสาร — ใช้ตอนอุปกรณ์ชนิดเดียวกันมีมากกว่า 1 เอกสาร (เช่น "วิธีใช้งาน" กับ "วิธีแก้ปัญหา")
 * แอดมินปริ้น QR ของหมวดนี้แทน QR รายเอกสารเดียว — สแกนแล้วมาเลือกอีกทีที่นี่ ไม่ต้องแปะหลาย QR บนเครื่องเดียว
 * ธีม nx · ตัวย่อ nxkp- · แบบ: docs/mockups/public-rest-nx-minimal.html (ผู้ใช้เลือกแบบ A 2569-10-07)
 */
export default async function KbCategoryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  const category = await prisma.kbCategory.findUnique({ where: { code }, select: { name: true } });
  const articles = category
    ? await prisma.kbArticle.findMany({
        where: { kbCategory: { code }, published: true, deletedAt: null },
        select: { publicToken: true, title: true, summary: true, attachments: { select: { contentType: true } } },
        orderBy: { title: "asc" },
      })
    : [];

  if (!category || articles.length === 0) {
    return (
      <PublicShell width="md">
        <KbPublicNav />
        {category ? (
          <KbPublicEmpty title={`หมวด${category.name}ยังไม่มีเอกสาร`} body="เอกสารของเครื่องนี้ยังไม่ได้เผยแพร่" />
        ) : (
          <KbPublicEmpty title="ไม่พบหมวดนี้" body="QR อาจไม่ถูกต้อง หรือหมวดถูกลบไปแล้ว" />
        )}
        <PublicFooter />
      </PublicShell>
    );
  }

  return (
    <PublicShell width="lg">
      <KbPublicNav />
      <header className="nxtk-top">
        <span className="nxtk-kind">
          <i><BookOpen strokeWidth={1.9} aria-hidden="true" /></i>
          คลังความรู้ IT
        </span>
        <h1>{category.name}</h1>
        <p>เลือกเอกสารที่ต้องการ {articles.length} เรื่อง</p>
      </header>
      <ul className="nxkp-rows">
        {articles.map((a) => {
          const note = attachmentNote(a.attachments.map((x) => x.contentType));
          return (
            <li key={a.publicToken}>
              <Link className="nxkp-row" href={`/kb/${a.publicToken}`}>
                <span>
                  <b>{a.title}</b>
                  {a.summary && <em>{a.summary}</em>}
                  {note && <small>{note}</small>}
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
      <PublicFooter />
    </PublicShell>
  );
}
