export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function AccessoriesPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="04" variant="accessory" path="/assets/accessories" title="อุปกรณ์เสริม" unit="รายการ" note="EXT.HDD, Hub, Adapter, แฟลชไดร์ฟ ฯลฯ" />;
}
