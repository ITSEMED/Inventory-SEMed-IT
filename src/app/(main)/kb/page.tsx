import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { getSignedUrls } from "@/lib/media";
import { KbList, type KbCategoryGroup } from "@/components/kb/kb-list";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

export default async function KbListPage() {
  const [articles, categories] = await Promise.all([
    prisma.kbArticle.findMany({
      where: { deletedAt: null },
      include: { attachments: { orderBy: { createdAt: "desc" } }, category: { select: { code: true, nameTh: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
  ]);

  const allPaths = articles.flatMap((a) => a.attachments.map((x) => x.filePath));
  const signed = allPaths.length ? await getSignedUrls(allPaths) : {};
  const base = siteUrl();

  const toCard = (a: (typeof articles)[number]) => ({
    id: a.id, publicToken: a.publicToken, title: a.title, summary: a.summary, contentMd: a.contentMd,
    published: a.published, categoryId: a.categoryId,
    attachments: a.attachments.map((x) => ({ id: x.id, fileName: x.fileName, contentType: x.contentType, url: signed[x.filePath] ?? null })),
  });

  // สารบัญ — จัดกลุ่มตามหมวดอุปกรณ์ (เรียงตามรหัสหมวด) เอกสารที่ไม่ผูกหมวดไปกองท้ายสุด
  const groups: KbCategoryGroup[] = [];
  for (const cat of categories) {
    const inCat = articles.filter((a) => a.category?.code === cat.code).map(toCard);
    if (inCat.length > 0) groups.push({ code: cat.code, nameTh: cat.nameTh, articles: inCat });
  }
  const uncategorized = articles.filter((a) => a.categoryId == null).map(toCard);
  if (uncategorized.length > 0) groups.push({ code: null, nameTh: "ทั่วไป / ไม่ระบุอุปกรณ์", articles: uncategorized });

  return (
    <div className="flex flex-col">
      <TopBar title="คลังความรู้ (KEDB)" subtitle="เอกสารวิธีแก้ปัญหาต่อรุ่นอุปกรณ์ — ปริ้น QR ไปแปะเครื่องได้ทันที ไม่ต้องล็อกอินสแกน" />
      <div className="flex-1 p-6">
        <KbList groups={groups} categories={categories.map((c) => ({ id: c.id, nameTh: c.nameTh }))} publicBaseUrl={base} />
      </div>
    </div>
  );
}
