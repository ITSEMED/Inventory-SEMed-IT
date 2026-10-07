export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AssetListNx } from "@/components/assets/asset-list-nx";
import { NxFx } from "@/components/nx/nx-fx";
import { getAssetCategoryCounts, getCategoryAssets } from "@/lib/assets-query";
import { nxFontVars } from "@/styles/nx-fonts";

export default async function ComputersPage() {
  const [{ rows, departments, stats }, categoryCounts] = await Promise.all([getCategoryAssets("01"), getAssetCategoryCounts()]);
  return (
    <PageShell title="คอมพิวเตอร์" subtitle={`ทั้งหมด ${stats.total} เครื่อง · PC, Notebook, AIO, Mini PC, Server`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AssetListNx
            nowMs={Date.now()}
            rows={rows}
            departments={departments}
            revalidatePath="/assets/computers"
            variant="computer"
            categoryCode="01"
            title="คอมพิวเตอร์"
            categoryCounts={categoryCounts}
          />
        </div>
      </div>
    </PageShell>
  );
}
