export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";

export default function NetworkPage() {
  return <AssetCategoryPage code="13" variant="network" path="/assets/network" title="อุปกรณ์เครือข่าย" unit="รายการ" />;
}
