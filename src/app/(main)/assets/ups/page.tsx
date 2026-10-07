export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";

export default function UpsPage() {
  return <AssetCategoryPage code="05" variant="ups" path="/assets/ups" title="เครื่องสำรองไฟ (UPS)" unit="เครื่อง" note="แจ้งเตือนเปลี่ยนแบตเตอรี่" />;
}
