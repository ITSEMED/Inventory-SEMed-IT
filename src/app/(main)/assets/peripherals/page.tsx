export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function PeripheralsPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="03" variant="peripheral" path="/assets/peripherals" title="คีย์บอร์ด / เมาส์" unit="รายการ" note="เบิก-จ่ายให้พนักงาน" />;
}
