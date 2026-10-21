export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function PhonesPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="06" variant="phone" path="/assets/phones" title="โทรศัพท์ตั้งโต๊ะ" unit="เครื่อง" />;
}
