export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function PhonesPage() {
  const { rows, departments, stats } = await getCategoryAssets("06");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="โทรศัพท์ตั้งโต๊ะ" subtitle={`ทั้งหมด ${stats.total} เครื่อง`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/phones"
        variant="phone"
        categoryCode="06"
      />
    </PageShell>
  );
}
