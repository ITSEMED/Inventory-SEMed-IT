export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap } from "@/lib/actions/_session";
import { getAgentChanges, AGENT_CHANGES_LIMIT, serverNowMs } from "@/lib/agent-computers-query";
import { AgentChangesNxView } from "@/components/agent-computers/agent-changes-nx-view";

const DAYS = 90;

export default async function AgentChangesPage() {
  await requireCap("agent:view");
  const changes = await getAgentChanges({ days: DAYS });
  const nowMs = serverNowMs();

  return (
    <PageShell subnav={<AgentSubnav />} title="การเปลี่ยนแปลงล่าสุด" subtitle={`สิ่งที่เปลี่ยนไปบนเครื่อง ${DAYS} วันล่าสุด`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AgentChangesNxView
            rows={changes.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() }))}
            days={DAYS}
            nowMs={nowMs}
            truncated={changes.length >= AGENT_CHANGES_LIMIT}
          />
        </div>
      </div>
    </PageShell>
  );
}
