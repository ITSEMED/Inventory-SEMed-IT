import { PageShell } from "@/components/layout/page-shell";
import { prisma } from "@/lib/prisma";
import { KbArticleForm } from "@/components/kb/kb-article-form";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

export default async function KbNewPage() {
  const [categories, tags] = await Promise.all([
    prisma.kbCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.kbTag.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <PageShell title="เขียนบทความใหม่" subtitle="คลังความรู้ (KEDB)">
      <KbArticleForm
        publicBaseUrl={siteUrl()}
        categories={categories.map((c) => ({ id: c.id, nameTh: c.name }))}
        allTags={tags.map((t) => t.name)}
      />
    </PageShell>
  );
}
