export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function AccessControlPage() {
  const { rows, departments, stats } = await getCategoryAssets("10");
  return (
    <div className="flex flex-col">
      <TopBar title="ระบบควบคุมการเข้าออก" subtitle={`ทั้งหมด ${stats.total} จุด`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/access-control"
          variant="accesscontrol"
          categoryCode="10"
        />
      </div>
    </div>
  );
}
