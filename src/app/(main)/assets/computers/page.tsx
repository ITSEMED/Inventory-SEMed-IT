export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";
import { viewGate } from "@/components/layout/require-view";

export default async function ComputersPage() {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  return <AssetCategoryPage code="01" variant="computer" path="/assets/computers" title="คอมพิวเตอร์" unit="เครื่อง" note="PC, Notebook, AIO, Mini PC, Server" />;
}
