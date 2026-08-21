export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function MonitorsPage() {
  const { rows, departments, stats } = await getCategoryAssets("02");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="จอมอนิเตอร์" subtitle={`ทั้งหมด ${stats.total} เครื่อง · ผูกกับคอมพิวเตอร์ที่ใช้งาน`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/monitors"
        variant="monitor"
        categoryCode="02"
      />
    </PageShell>
  );
}
