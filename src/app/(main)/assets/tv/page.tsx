export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function TvPage() {
  const { rows, departments, stats } = await getCategoryAssets("08");
  return (
    <div className="flex flex-col">
      <TopBar title="โทรทัศน์" subtitle={`ทั้งหมด ${stats.total} เครื่อง`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/tv"
          variant="generic"
          categoryCode="08"
        />
      </div>
    </div>
  );
}
