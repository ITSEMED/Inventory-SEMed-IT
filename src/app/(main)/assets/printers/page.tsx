export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function PrintersPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="14" variant="generic" path="/assets/printers" title="เครื่องพิมพ์" unit="เครื่อง" />;
}
