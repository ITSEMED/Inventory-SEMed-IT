export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function AccessoriesPage() {
  const { rows, departments, stats } = await getCategoryAssets("04");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="อุปกรณ์เสริม" subtitle={`ทั้งหมด ${stats.total} รายการ · EXT.HDD, Hub, Adapter, แฟลชไดร์ฟ ฯลฯ`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/accessories"
        variant="accessory"
        categoryCode="04"
      />
    </PageShell>
  );
}
