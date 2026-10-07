export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";

export default function AccessoriesPage() {
  return <AssetCategoryPage code="04" variant="accessory" path="/assets/accessories" title="อุปกรณ์เสริม" unit="รายการ" note="EXT.HDD, Hub, Adapter, แฟลชไดร์ฟ ฯลฯ" />;
}
