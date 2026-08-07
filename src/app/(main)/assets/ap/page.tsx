export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function ApPage() {
  const { rows, departments, stats } = await getCategoryAssets("11");
  return (
    <PageShell title="Access Point Wifi" subtitle={`ทั้งหมด ${stats.total} จุด`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/ap"
        variant="ap"
        categoryCode="11"
      />
    </PageShell>
  );
}
