import { PageShell } from "@/components/layout/page-shell";
import { viewGate } from "@/components/layout/require-view";
import { NxFx } from "@/components/nx/nx-fx";
import { NxWifiKeys } from "@/components/network/nx-wifi-keys";
import { hasCap } from "@/lib/actions/_session";
import { getWifiPageData } from "@/lib/network/wifi-load";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

/** WiFi และรหัสอุปกรณ์ — หน้าจอ: components/network/nx-wifi-keys.tsx · ข้อมูล: lib/network/wifi-load.ts · action: lib/actions/wifi.ts */
export default async function WifiKeysPage() {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const [data, reveal, create, update, remove, editDevice] = await Promise.all([
    getWifiPageData(),
    hasCap("secret:reveal"),
    hasCap("network:create"),
    hasCap("network:update"),
    hasCap("network:delete"),
    hasCap("asset:update"),
  ]);
  const missing = data.devices.filter((d) => !d.hasPassword).length;
  return (
    <PageShell title="WiFi และรหัสอุปกรณ์" subtitle={`วง WiFi ${data.networks.length} วง · อุปกรณ์เครือข่าย ${data.devices.length} เครื่อง (ยังไม่มีรหัส ${missing})`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxWifiKeys data={data} can={{ reveal, create, update, remove, editDevice }} />
        </div>
      </div>
    </PageShell>
  );
}
