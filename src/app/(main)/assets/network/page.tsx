export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function NetworkPage() {
  const { rows, departments, stats } = await getCategoryAssets("13");
  return (
    <div className="flex flex-col">
      <TopBar title="อุปกรณ์เครือข่าย" subtitle={`ทั้งหมด ${stats.total} รายการ`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/network"
          variant="network"
          categoryCode="13"
        />
      </div>
    </div>
  );
}
