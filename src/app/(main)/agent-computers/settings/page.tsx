export const dynamic = "force-dynamic";

import { TopBar } from "@/components/layout/topbar";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { BlacklistSettings } from "@/components/agent-computers/blacklist-settings";
import { AgentSecretRotationCard } from "@/components/agent-computers/agent-secret-rotation-card";
import { getAgentSecretStatus } from "@/lib/agent-computers/shared-secret";
import { HardwareHealthSettings } from "@/components/agent-computers/hardware-health-settings";
import { AGENT_HEALTH_THRESHOLDS_KEY, parseAgentHealthThresholds } from "@/lib/agent-computers/health-thresholds";

export default async function AgentComputersSettingsPage() {
  await requireAuth();
  const canWrite = await hasCap("agent:update");

  if (!canWrite) {
    return (
      <div className="flex flex-col">
        <TopBar title="ตั้งค่า Agent Computers" subtitle="เกณฑ์สุขภาพเครื่อง / Blacklist ซอฟต์แวร์ / รายชื่อ EDR" />
        <div className="px-4 pt-4 md:px-6"><AgentSubnav /></div>
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">ไม่มีสิทธิ์แก้ไขหน้านี้</p></div>
      </div>
    );
  }

  const [blacklist, edrNames, secretStatus, healthSetting] = await Promise.all([
    prisma.softwareBlacklistEntry.findMany({ orderBy: { keyword: "asc" } }),
    prisma.edrProductName.findMany({ orderBy: { keyword: "asc" } }),
    getAgentSecretStatus(),
    prisma.appSetting.findUnique({ where: { key: AGENT_HEALTH_THRESHOLDS_KEY }, select: { value: true } }),
  ]);

  return (
    <div className="flex flex-col">
      <TopBar title="ตั้งค่า Agent Computers" subtitle="เกณฑ์สุขภาพเครื่อง / Blacklist ซอฟต์แวร์ / รายชื่อ EDR" />
      <div className="px-4 pt-4 md:px-6"><AgentSubnav /></div>
      <div className="flex-1 space-y-6 p-6">
        <AgentSecretRotationCard createdAt={secretStatus.createdAt} nextRotationDue={secretStatus.nextRotationDue} />
        <HardwareHealthSettings thresholds={parseAgentHealthThresholds(healthSetting?.value ?? null)} />
        <BlacklistSettings blacklist={blacklist} edrNames={edrNames} />
      </div>
    </div>
  );
}
