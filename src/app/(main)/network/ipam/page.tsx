export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { NxIpam } from "@/components/network/nx-ipam";
import { getIpamPageData } from "@/lib/ipam/ipam-data";
import { viewGate } from "@/components/layout/require-view";

/** IPAM — หน้าจอ: components/network/nx-ipam.tsx · ข้อมูล: lib/ipam/ipam-data.ts · ตรรกะของผัง: lib/ipam/ipam.pure.ts */
export default async function IpamPage() {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const data = await getIpamPageData();
  const configured = data.subnets.filter((s) => s.networkId !== null).length;
  const sitesWithNet = new Set(data.subnets.map((s) => s.siteId)).size;

  return (
    <PageShell
      title="แผนผัง IP (IPAM)"
      subtitle={data.subnets.length ? `${data.subnets.length} วง · ${sitesWithNet} จาก ${data.sites.length} สาขา${configured < data.subnets.length ? ` · ยังไม่ได้ตั้ง ${data.subnets.length - configured} วง` : ""}` : "ยังไม่มีวงเครือข่าย"}
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxIpam data={data} />
        </div>
      </div>
    </PageShell>
  );
}
