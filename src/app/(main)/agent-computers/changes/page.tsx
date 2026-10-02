export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { requireCap } from "@/lib/actions/_session";
import { getAgentChanges } from "@/lib/agent-computers-query";
import { AgentChangesTable } from "@/components/agent-computers/agent-changes-table";

export default async function AgentChangesPage() {
  await requireCap("agent:view");
  const changes = await getAgentChanges({ days: 90 });

  return (
    <PageShell subnav={<AgentSubnav />} title="การเปลี่ยนแปลงล่าสุด" subtitle={`Agent Computers · ${changes.length} รายการ (90 วันล่าสุด)`}>
      <AgentChangesTable data={changes} />
    </PageShell>
  );
}
