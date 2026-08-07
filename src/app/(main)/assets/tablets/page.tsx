export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function TabletsPage() {
  const { rows, departments, stats } = await getCategoryAssets("07");
  return (
    <PageShell title="แท็บเล็ต" subtitle={`ทั้งหมด ${stats.total} เครื่อง`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/tablets"
        variant="tablet"
        categoryCode="07"
      />
    </PageShell>
  );
}
