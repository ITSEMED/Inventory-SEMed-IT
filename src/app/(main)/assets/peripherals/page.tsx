export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { AssetListTable } from "@/components/assets/asset-list-table";
import { getCategoryAssets } from "@/lib/assets-query";

export default async function PeripheralsPage() {
  const { rows, departments, stats } = await getCategoryAssets("03");
  return (
    <div className="flex flex-col">
      <TopBar title="คีย์บอร์ด / เมาส์" subtitle={`ทั้งหมด ${stats.total} รายการ · เบิก-จ่ายให้พนักงาน`} />
      <div className="flex-1 p-6">
        <AssetListTable
          data={rows}
          departments={departments}
          revalidatePath="/assets/peripherals"
          variant="peripheral"
          categoryCode="03"
        />
      </div>
    </div>
  );
}
