export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function CctvPage() {
  const { rows, departments, stats } = await getCategoryAssets("12");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="กล้องวงจรปิด (CCTV)" subtitle={`ทั้งหมด ${stats.total} ตัว`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/cctv"
        variant="generic"
        categoryCode="12"
      />
    </PageShell>
  );
}
