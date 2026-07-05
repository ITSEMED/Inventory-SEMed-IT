export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function TabletsPage() {
  const { rows, departments, stats } = await getCategoryAssets("07");
  return (
    <div className="flex flex-col">
      <TopBar title="แท็บเล็ต" subtitle={`ทั้งหมด ${stats.total} เครื่อง`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/tablets"
          variant="tablet"
          categoryCode="07"
        />
      </div>
    </div>
  );
}
