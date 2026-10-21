import { PageShell } from "@/components/layout/page-shell";
import { prisma } from "@/lib/prisma";
import { KbArticleForm } from "@/components/kb/kb-article-form";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");
}

export default async function KbNewPage() {
  const denied = await viewGate("kb:view");
  if (denied) return denied;
  const [categories, tags] = await Promise.all([
    prisma.kbCategory.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.kbTag.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <PageShell title="เขียนบทความใหม่" subtitle="คลังความรู้ (KEDB)">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <KbArticleForm
            publicBaseUrl={siteUrl()}
            categories={categories.map((c) => ({ id: c.id, nameTh: c.name }))}
            allTags={tags.map((t) => t.name)}
          />
        </div>
      </div>
    </PageShell>
  );
}
