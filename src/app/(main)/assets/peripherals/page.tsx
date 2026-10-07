export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";

export default function PeripheralsPage() {
  return <AssetCategoryPage code="03" variant="peripheral" path="/assets/peripherals" title="คีย์บอร์ด / เมาส์" unit="รายการ" note="เบิก-จ่ายให้พนักงาน" />;
}
