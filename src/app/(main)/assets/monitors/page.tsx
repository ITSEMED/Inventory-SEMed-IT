export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function MonitorsPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="02" variant="monitor" path="/assets/monitors" title="จอมอนิเตอร์" unit="เครื่อง" note="ผูกกับคอมพิวเตอร์ที่ใช้งาน" />;
}
