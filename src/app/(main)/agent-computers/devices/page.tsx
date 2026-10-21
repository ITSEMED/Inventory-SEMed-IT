export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { getAgentOverviewDevices } from "@/lib/agent-computers-query";
import { getAgentEnrollmentQueue } from "@/lib/agent-computers/enrollment-queue";
import { AgentDevicesNxView } from "@/components/agent-computers/agent-devices-nx-view";
import { AgentEnrollmentQueue } from "@/components/agent-computers/agent-enrollment-queue";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";

export default async function AgentComputersDevicesPage() {
  const [, devices, queue, canWrite] = await Promise.all([
    requireCap("agent:view"),
    getAgentOverviewDevices(),
    getAgentEnrollmentQueue(),
    hasCap("agent:update"),
  ]);
  const online = devices.filter((d) => d.tier === "online").length;
  const waiting = queue.filter((r) => r.status === "pending").length;

  return (
    <PageShell subnav={<AgentSubnav />} title="รายการเครื่อง" subtitle={`เครื่องที่รายงานตัวทั้งหมด ${devices.length} เครื่อง · ออนไลน์ ${online} เครื่อง${waiting > 0 ? ` · รออนุมัติ ${waiting} เครื่อง` : ""}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AgentEnrollmentQueue rows={queue} canWrite={canWrite} />
          <AgentDevicesNxView devices={devices} currentAgentVersion={AGENT_CURRENT_VERSION} canWrite={canWrite} />
        </div>
      </div>
    </PageShell>
  );
}
