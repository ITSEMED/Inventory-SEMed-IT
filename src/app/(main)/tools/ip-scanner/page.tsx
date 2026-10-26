import { PageShell } from "@/components/layout/page-shell";
import { viewGate } from "@/components/layout/require-view";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { NxIpScanner } from "@/components/ip-scanner/nx-ip-scanner";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { getIpScannerPageData } from "@/lib/ip-scanner/load";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

/** สแกน IP ในองค์กร — หน้าจอ: components/ip-scanner/ · ข้อมูล/การเทียบทะเบียน: lib/ip-scanner/ · ผลสแกนมาจาก Agent (api/agent/ip-scan) */
export default async function IpScannerPage() {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const [data, canUpdate, canEditAsset, op] = await Promise.all([
    getIpScannerPageData(Date.now()),
    hasCap("network:update"),
    hasCap("asset:update"),
    getOperator(),
  ]);
  const online = data.vlans.reduce((n, v) => n + v.counts.online, 0);
  return (
    <PageShell title="สแกน IP เครือข่าย" subtitle={data.scanner ? `ออนไลน์ ${online} เครื่อง ใน ${data.vlans.length} วง VLAN · เทียบกับทะเบียนอุปกรณ์` : "ยังไม่ได้ตั้งเครื่องสแกน"}>
      <RealtimeRefresh topics={["ip-scanner"]} />
      <div className={nxFontVars}>
        <div className="nasx">
          <NxIpScanner data={data} canUpdate={canUpdate} canBind={canUpdate && canEditAsset} isAdmin={op.isSystemAdmin} />
        </div>
      </div>
    </PageShell>
  );
}
