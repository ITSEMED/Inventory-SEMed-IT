export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function PhonesPage() {
  const { rows, departments, stats } = await getCategoryAssets("06");
  return (
    <div className="flex flex-col">
      <TopBar title="โทรศัพท์ตั้งโต๊ะ" subtitle={`ทั้งหมด ${stats.total} เครื่อง`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/phones"
          variant="phone"
          categoryCode="06"
        />
      </div>
    </div>
  );
}
