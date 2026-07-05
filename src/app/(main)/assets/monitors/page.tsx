export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function MonitorsPage() {
  const { rows, departments, stats } = await getCategoryAssets("02");
  return (
    <div className="flex flex-col">
      <TopBar title="จอมอนิเตอร์" subtitle={`ทั้งหมด ${stats.total} เครื่อง · ผูกกับคอมพิวเตอร์ที่ใช้งาน`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/monitors"
          variant="monitor"
          categoryCode="02"
        />
      </div>
    </div>
  );
}
