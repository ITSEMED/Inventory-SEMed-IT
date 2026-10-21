import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { NxRacks } from "@/components/network/nx-racks";
import { getRackSites, getRackViews } from "@/lib/racks/rack-data";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** รายการตู้ Rack — หน้าจอ: components/network/nx-racks.tsx · ข้อมูล: lib/racks/rack-data.ts · ตรรกะ: lib/racks/rack-view.pure.ts */
export default async function NetworkRacksPage() {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const [racks, sites] = await Promise.all([getRackViews(), getRackSites()]);

  return (
    <PageShell title="Visual Rack & Port Mapping" subtitle="ผังตู้ Rack และพอร์ตสวิตช์ — ตามหาสาย LAN หน้างานได้เร็วขึ้น">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxRacks racks={racks} sites={sites} />
        </div>
      </div>
    </PageShell>
  );
}
