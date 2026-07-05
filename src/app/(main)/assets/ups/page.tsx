export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function UpsPage() {
  const { rows, departments, stats } = await getCategoryAssets("05");
  return (
    <div className="flex flex-col">
      <TopBar title="เครื่องสำรองไฟ (UPS)" subtitle={`ทั้งหมด ${stats.total} เครื่อง · แจ้งเตือนเปลี่ยนแบตเตอรี่`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/ups"
          variant="ups"
          categoryCode="05"
        />
      </div>
    </div>
  );
}
