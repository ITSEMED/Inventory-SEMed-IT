export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function TvPage() {
  const { rows, departments, stats } = await getCategoryAssets("08");
  return (
    <PageShell title="โทรทัศน์" subtitle={`ทั้งหมด ${stats.total} เครื่อง`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/tv"
        variant="generic"
        categoryCode="08"
      />
    </PageShell>
  );
}
