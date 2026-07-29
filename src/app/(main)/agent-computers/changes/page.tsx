export const dynamic = "force-dynamic";
import { TopBar } from "@/components/layout/topbar";
import { requireAuth } from "@/lib/actions/_session";
import { getAgentChanges } from "@/lib/agent-computers-query";
import { AgentChangesTable } from "@/components/agent-computers/agent-changes-table";

export default async function AgentChangesPage() {
  await requireAuth();
  const changes = await getAgentChanges({ days: 90 });

  return (
    <div className="flex flex-col">
      <TopBar title="การเปลี่ยนแปลงล่าสุด" subtitle={`Agent Computers · ${changes.length} รายการ (90 วันล่าสุด)`} />
      <div className="flex-1 p-6">
        <AgentChangesTable data={changes} />
      </div>
    </div>
  );
}
