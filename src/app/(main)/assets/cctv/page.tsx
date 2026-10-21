export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function CctvPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="12" variant="generic" path="/assets/cctv" title="กล้องวงจรปิด (CCTV)" unit="ตัว" />;
}
