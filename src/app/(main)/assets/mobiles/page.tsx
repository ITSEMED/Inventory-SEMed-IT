export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function MobilesPage() {
  const { rows, departments, stats } = await getCategoryAssets("09");
  return (
    <div className="flex flex-col">
      <TopBar title="โทรศัพท์มือถือ" subtitle={`ทั้งหมด ${stats.total} เครื่อง`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/mobiles"
          variant="mobile"
          categoryCode="09"
        />
      </div>
    </div>
  );
}
