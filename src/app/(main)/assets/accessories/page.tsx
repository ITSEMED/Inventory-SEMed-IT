export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function AccessoriesPage() {
  const { rows, departments, stats } = await getCategoryAssets("04");
  return (
    <div className="flex flex-col">
      <TopBar title="อุปกรณ์เสริม" subtitle={`ทั้งหมด ${stats.total} รายการ · EXT.HDD, Hub, Adapter, แฟลชไดร์ฟ ฯลฯ`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/accessories"
          variant="accessory"
          categoryCode="04"
        />
      </div>
    </div>
  );
}
