export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function MobilesPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="09" variant="mobile" path="/assets/mobiles" title="โทรศัพท์มือถือ" unit="เครื่อง" />;
}
