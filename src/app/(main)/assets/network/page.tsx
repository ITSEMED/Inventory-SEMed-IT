export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function NetworkPage() {
  const { rows, departments, stats } = await getCategoryAssets("13");
  return (
    <PageShell title="อุปกรณ์เครือข่าย" subtitle={`ทั้งหมด ${stats.total} รายการ`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/network"
        variant="network"
        categoryCode="13"
      />
    </PageShell>
  );
}
