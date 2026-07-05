export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function CctvPage() {
  const { rows, departments, stats } = await getCategoryAssets("12");
  return (
    <div className="flex flex-col">
      <TopBar title="กล้องวงจรปิด (CCTV)" subtitle={`ทั้งหมด ${stats.total} ตัว`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/cctv"
          variant="generic"
          categoryCode="12"
        />
      </div>
    </div>
  );
}
