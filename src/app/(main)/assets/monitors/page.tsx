export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";

export default function MonitorsPage() {
  return <AssetCategoryPage code="02" variant="monitor" path="/assets/monitors" title="จอมอนิเตอร์" unit="เครื่อง" note="ผูกกับคอมพิวเตอร์ที่ใช้งาน" />;
}
