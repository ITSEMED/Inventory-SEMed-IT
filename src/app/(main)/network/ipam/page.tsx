export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { NxIpam } from "@/components/network/nx-ipam";
import { getIpamSubnets } from "@/lib/ipam/ipam-data";
import { viewGate } from "@/components/layout/require-view";

/** IPAM — หน้าจอ: components/network/nx-ipam.tsx · ข้อมูล: lib/ipam/ipam-data.ts · ตรรกะของผัง: lib/ipam/ipam.pure.ts */
export default async function IpamPage() {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const subnets = await getIpamSubnets();
  const withReg = subnets.filter((s) => s.reg.length > 0);

  return (
    <PageShell
      title="IPAM — แผนผัง IP Address"
      subtitle={withReg.length ? `${withReg.length} วง · ${withReg.reduce((n, s) => n + s.reg.length, 0)} เครื่องในทะเบียน` : "ยังไม่มีวงเครือข่าย"}
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxIpam subnets={subnets} />
        </div>
      </div>
    </PageShell>
  );
}
