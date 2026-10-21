export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function TabletsPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="07" variant="tablet" path="/assets/tablets" title="แท็บเล็ต" unit="เครื่อง" />;
}
