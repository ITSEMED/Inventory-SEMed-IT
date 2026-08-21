export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function ComputersPage() {
  const { rows, departments, stats } = await getCategoryAssets("01");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="คอมพิวเตอร์" subtitle={`ทั้งหมด ${stats.total} เครื่อง · PC, Notebook, AIO, Mini PC, Server`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/computers"
        variant="computer"
        categoryCode="01"
      />
    </PageShell>
  );
}
