export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function ApPage() {
  const { rows, departments, stats } = await getCategoryAssets("11");
  return (
    <div className="flex flex-col">
      <TopBar title="Access Point Wifi" subtitle={`ทั้งหมด ${stats.total} จุด`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/ap"
          variant="ap"
          categoryCode="11"
        />
      </div>
    </div>
  );
}
