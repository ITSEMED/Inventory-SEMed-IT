export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetCategoryNav } from "@/components/assets/asset-category-nav";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function UpsPage() {
  const { rows, departments, stats } = await getCategoryAssets("05");
  return (
    <PageShell subnav={<AssetCategoryNav />} title="เครื่องสำรองไฟ (UPS)" subtitle={`ทั้งหมด ${stats.total} เครื่อง · แจ้งเตือนเปลี่ยนแบตเตอรี่`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/ups"
        variant="ups"
        categoryCode="05"
      />
    </PageShell>
  );
}
