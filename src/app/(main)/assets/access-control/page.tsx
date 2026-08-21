export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function AccessControlPage() {
  const { rows, departments, stats } = await getCategoryAssets("10");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="ระบบควบคุมการเข้าออก" subtitle={`ทั้งหมด ${stats.total} จุด`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/access-control"
        variant="accesscontrol"
        categoryCode="10"
      />
    </PageShell>
  );
}
