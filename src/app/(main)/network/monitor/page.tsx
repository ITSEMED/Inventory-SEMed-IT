import { PageShell } from "@/components/layout/page-shell";
import { viewGate } from "@/components/layout/require-view";
import { NxFx } from "@/components/nx/nx-fx";
import { NxMonitor } from "@/components/network/nx-monitor";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { hasCap } from "@/lib/actions/_session";
import { getMonitorPageData } from "@/lib/monitor/load";
import { nxFontVars } from "@/styles/nx-fonts";

export const dynamic = "force-dynamic";

/**
 * เฝ้าระวังบริการ + วันหมดอายุโดเมน/SSL — หน้าจอ components/network/nx-monitor.tsx · ข้อมูล lib/monitor/load.ts
 * action lib/actions/monitor.ts · ผลตรวจเข้า /api/agent/monitor (เครื่องสแกนของโรงพยาบาล) · handoff docs/handoff-service-monitor.md
 */
export default async function ServiceMonitorPage() {
  const denied = await viewGate("network:view");
  if (denied) return denied;
  const [data, create, update, remove] = await Promise.all([
    getMonitorPageData(),
    hasCap("network:create"),
    hasCap("network:update"),
    hasCap("network:delete"),
  ]);
  const down = data.services.filter((s) => s.status === "down").length;
  return (
    <PageShell title="เฝ้าระวังบริการ" subtitle={`${data.services.length} บริการ${down ? ` · ล่ม ${down}` : ""} · โดเมน ${data.domains.length}`}>
      <RealtimeRefresh topics={["service-monitor"]} />
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxMonitor data={data} can={{ create, update, remove }} />
        </div>
      </div>
    </PageShell>
  );
}
