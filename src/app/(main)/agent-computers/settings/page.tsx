export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";
import { AgentSettingsNxView } from "@/components/agent-computers/agent-settings-nx-view";
import { getAgentSecretStatus } from "@/lib/agent-computers/shared-secret";
import { AGENT_HEALTH_THRESHOLDS_KEY, parseAgentHealthThresholds } from "@/lib/agent-computers/health-thresholds";
import "@/styles/nx-theme.css";
import "@/components/agent-computers/nx-agent.css";
import { viewGate } from "@/components/layout/require-view";

const TITLE = "ตั้งค่า Agent";
const SUBTITLE = "เกณฑ์สุขภาพเครื่อง · Blacklist ซอฟต์แวร์ · รายชื่อ EDR · Secret กลาง";

export default async function AgentComputersSettingsPage() {
  const denied = await viewGate("agent:view");
  if (denied) return denied;
  await requireAuth();
  const canWrite = await hasCap("agent:update");

  if (!canWrite) {
    return (
      <PageShell subnav={<AgentSubnav />} title={TITLE} subtitle={SUBTITLE}>
        <div className={nxFontVars}>
          <div className="nasx">
            <div className="nxag">
              <div className="nxag-wrap">
                <section className="nx-card"><p className="nxag-none" style={{ padding: 0 }}>บัญชีนี้ไม่มีสิทธิ์แก้ไขการตั้งค่าของ Agent</p></section>
              </div>
            </div>
          </div>
        </div>
      </PageShell>
    );
  }

  const [blacklist, edrNames, secretStatus, healthSetting] = await Promise.all([
    prisma.softwareBlacklistEntry.findMany({ orderBy: { keyword: "asc" }, select: { id: true, keyword: true, category: true, isActive: true } }),
    prisma.edrProductName.findMany({ orderBy: { keyword: "asc" }, select: { id: true, keyword: true, isActive: true } }),
    getAgentSecretStatus(),
    prisma.appSetting.findUnique({ where: { key: AGENT_HEALTH_THRESHOLDS_KEY }, select: { value: true } }),
  ]);

  return (
    <PageShell subnav={<AgentSubnav />} title={TITLE} subtitle={SUBTITLE}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AgentSettingsNxView
            thresholds={parseAgentHealthThresholds(healthSetting?.value ?? null)}
            blacklist={blacklist}
            edrNames={edrNames}
            secretCreatedAtLabel={formatDateTime(secretStatus.createdAt)}
            secretNextRotationLabel={formatDateTime(secretStatus.nextRotationDue)}
          />
        </div>
      </div>
    </PageShell>
  );
}
