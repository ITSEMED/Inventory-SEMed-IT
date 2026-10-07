export const dynamic = "force-dynamic";
import { AssetCategoryPage } from "@/components/assets/asset-category-page";

export default function ComputersPage() {
  return <AssetCategoryPage code="01" variant="computer" path="/assets/computers" title="คอมพิวเตอร์" unit="เครื่อง" note="PC, Notebook, AIO, Mini PC, Server" />;
}
