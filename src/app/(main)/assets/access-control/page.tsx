export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function AccessControlPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="10" variant="accesscontrol" path="/assets/access-control" title="ระบบควบคุมการเข้าออก" unit="จุด" />;
}
