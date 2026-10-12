export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { SitesView } from "./site-coords-form";

export default async function SettingsSitesPage() {
  await requireCap("network:view");
  const sites = await prisma.site.findMany({
    orderBy: { code: "asc" },
    include: { _count: { select: { assets: true, floorPlans: true, branchLocations: true } } },
  });

  return (
    <PageShell title="สาขา อาคาร และห้อง" subtitle="ชื่อ ประเภท พิกัดบนแผนที่ และห้องในแต่ละอาคาร">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <SitesView
            sites={sites.map((s) => ({
              id: s.id,
              code: s.code,
              name: s.name,
              kind: s.kind,
              latitude: s.latitude,
              longitude: s.longitude,
              assetCount: s._count.assets,
              floorCount: s._count.floorPlans,
              locationCount: s._count.branchLocations,
            }))}
          />
        </div>
      </div>
    </PageShell>
  );
}
