export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function MobilesPage() {
  const { rows, departments, stats } = await getCategoryAssets("09");
  return (
    <PageShell title="โทรศัพท์มือถือ" subtitle={`ทั้งหมด ${stats.total} เครื่อง`}>
      <AssetListTable
        nowMs={Date.now()}
        data={rows}
        departments={departments}
        revalidatePath="/assets/mobiles"
        variant="mobile"
        categoryCode="09"
      />
    </PageShell>
  );
}
