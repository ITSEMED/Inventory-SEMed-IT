export const dynamic = "force-dynamic";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { Card, CardContent } from "@/components/ui/card";
import { requireCap } from "@/lib/actions/_session";
import { getRolloutCoverage } from "@/lib/agent-computers-query";
import { RolloutCoverageTable } from "@/components/agent-computers/rollout-coverage-table";

export default async function AgentRolloutPage() {
  await requireCap("agent:read");
  const { covered, total, missing } = await getRolloutCoverage();
  const percent = total > 0 ? Math.round((covered / total) * 100) : 100;

  return (
    <PageShell subnav={<AgentSubnav />} title="ความคืบหน้าติดตั้ง" subtitle="เทียบเครื่องคอมพิวเตอร์ที่ลง Agent แล้วกับทั้งหมดในทะเบียน">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-6 py-5">
          <div>
            <p className="text-sm text-muted-foreground">ลง Agent แล้ว</p>
            <p className="text-3xl font-bold">
              {covered} <span className="text-lg font-normal text-muted-foreground">/ {total} เครื่อง ({percent}%)</span>
            </p>
          </div>
          <div className="h-2 w-full max-w-md flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
          </div>
        </CardContent>
      </Card>
      <RolloutCoverageTable data={missing} />
    </PageShell>
  );
}
