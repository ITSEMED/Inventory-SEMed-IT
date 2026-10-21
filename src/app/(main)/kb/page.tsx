import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { getSignedUrls } from "@/lib/media";
import { KbList, type KbArticleCard, type KbCategoryOpt } from "@/components/kb/kb-list";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

/** การ์ดบทความอย่างที่เก็บลง cache — ไฟล์แนบยังเป็น "path" ยังไม่เซ็นเป็น signed URL */
type CachedKbCard = Omit<KbArticleCard, "attachments"> & {
  attachments: { id: number; fileName: string | null; contentType: string | null; filePath: string }[];
};

// ⚠️ ห้ามเซ็น signed URL (getSignedUrls) ไว้ข้างในฟังก์ชันที่ unstable_cache ครอบเด็ดขาด — โทเคนมีอายุ
// แค่ 1 ชม. (TTL ใน lib/media.ts) แต่ cache เก็บค่าที่เซ็นแล้วข้ามคำขอ/ข้าม deployment และเป็น
// stale-while-revalidate พอหน้านี้ไม่มีคนเปิดนานเกิน 1 ชม. คำขอแรกที่กลับมาเปิดจะได้ของเก่าที่หมดอายุ
// ไปแล้ว = ไฟล์แนบเปิดไม่ได้/รูปไม่ขึ้น โดยไม่มี error ให้เห็น (บั๊กจริงที่เจอบนหน้า /vendors 2569-09-17)
// → cache แค่ path แล้วเซ็นข้างนอกทุกคำขอ
//
// ไม่มีการกรองตามผู้ใช้ — บทความ+จำนวนเข้าชมเป็นชุดเดียวกันสำหรับทุกคน revalidate 60 วิ (ไม่ใช่กระดาน
// ปฏิบัติการที่แก้กันตลอดวันเหมือนตั๋ว) จำนวนเข้าชมอาจเห็นค้างได้บ้างในช่วงสั้นๆ ยอมรับได้ (แค่ตัวเลข
// สถิติ ไม่กระทบการใช้งานจริง)
const getCachedKbData = unstable_cache(
  async () => {
    const [articles, categories] = await Promise.all([
      prisma.kbArticle.findMany({
        where: { deletedAt: null },
        include: {
          attachments: { orderBy: { createdAt: "desc" } },
          kbCategory: { select: { id: true, name: true } },
          tags: { select: { tag: { select: { name: true } } } },
        },
        orderBy: { updatedAt: "desc" },
        // เดิมไม่จำกัดแถวเลย ดึง contentMd (เนื้อหาเต็ม) + ไฟล์แนบของทุกบทความทุกครั้ง — ใส่เพดานกันคลัง
        // ความรู้โตแล้วหน้าเว็บหนักขึ้นเรื่อย ๆ โดยไม่มีใครรู้ตัว (บทความปัจจุบันยังห่างไกลตัวเลขนี้มาก)
        take: 300,
      }),
      prisma.kbCategory.findMany({ select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }),
    ]);

    const cards: CachedKbCard[] = articles.map((a) => ({
      id: a.id, publicToken: a.publicToken, articleCode: a.articleCode, title: a.title, summary: a.summary, contentMd: a.contentMd,
      published: a.published, kbCategoryId: a.kbCategoryId, kbCategoryName: a.kbCategory?.name ?? null, viewCount: a.viewCount,
      helpfulCount: a.helpfulCount, notHelpfulCount: a.notHelpfulCount,
      attachments: a.attachments.map((x) => ({ id: x.id, fileName: x.fileName, contentType: x.contentType, filePath: x.filePath })),
      tags: a.tags.map((t) => t.tag.name),
    }));

    const categoryOpts: KbCategoryOpt[] = categories.map((c) => ({
      id: c.id, name: c.name, code: c.code, count: cards.filter((a) => a.kbCategoryId === c.id).length,
    }));

    return { cards, categoryOpts };
  },
  ["kb-list-data-v2"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.kb] }
);

export default async function KbListPage() {
  const denied = await viewGate("kb:view");
  if (denied) return denied;
  const { cards: cachedCards, categoryOpts } = await getCachedKbData();

  // เซ็น signed URL ตรงนี้ "ทุกคำขอ" — นอก unstable_cache เสมอ (ดูเหตุผลเต็มที่คำเตือนด้านบน)
  const signed = await getSignedUrls(cachedCards.flatMap((a) => a.attachments.map((x) => x.filePath)));
  const cards: KbArticleCard[] = cachedCards.map((a) => ({
    ...a,
    attachments: a.attachments.map((x) => ({ id: x.id, fileName: x.fileName, contentType: x.contentType, url: signed[x.filePath] ?? null })),
  }));
  const topViewed = [...cards].sort((a, b) => b.viewCount - a.viewCount).slice(0, 5);
  const base = siteUrl();

  return (
    <PageShell title="คลังความรู้ (KEDB)" subtitle="เอกสารวิธีแก้ปัญหาต่อรุ่นอุปกรณ์ — ปริ้น QR ไปแปะเครื่องได้ทันที ไม่ต้องล็อกอินสแกน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <KbList
            articles={cards}
            categories={categoryOpts}
            topViewed={topViewed}
            publicBaseUrl={base}
          />
        </div>
      </div>
    </PageShell>
  );
}
