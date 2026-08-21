export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function PeripheralsPage() {
  const { rows, departments, stats } = await getCategoryAssets("03");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="คีย์บอร์ด / เมาส์" subtitle={`ทั้งหมด ${stats.total} รายการ · เบิก-จ่ายให้พนักงาน`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/peripherals"
        variant="peripheral"
        categoryCode="03"
      />
    </PageShell>
  );
}
