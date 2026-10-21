export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function UpsPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="05" variant="ups" path="/assets/ups" title="เครื่องสำรองไฟ (UPS)" unit="เครื่อง" note="แจ้งเตือนเปลี่ยนแบตเตอรี่" />;
}
