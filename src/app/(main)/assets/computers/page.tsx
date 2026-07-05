export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function ComputersPage() {
  const { rows, departments, stats } = await getCategoryAssets("01");
  return (
    <div className="flex flex-col">
      <TopBar title="คอมพิวเตอร์" subtitle={`ทั้งหมด ${stats.total} เครื่อง · PC, Notebook, AIO, Mini PC, Server`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/computers"
          variant="computer"
          categoryCode="01"
        />
      </div>
    </div>
  );
}
