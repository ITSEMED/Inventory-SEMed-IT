export const dynamic = "force-dynamic";
import { MonitorCheck, MonitorX } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { Card, CardContent } from "@/components/ui/card";
import { requireCap } from "@/lib/actions/_session";
import { getRolloutCoverage } from "@/lib/agent-computers-query";
import { RolloutCoverageTable } from "@/components/agent-computers/rollout-coverage-table";

function CoverageStat({ icon: Icon, label, value, tone }: { icon: typeof MonitorCheck; label: string; value: number; tone: "good" | "bad" }) {
  return (
    <Card className={tone === "good" ? "border-primary/25" : "border-destructive/25"}>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone === "good" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>
          <Icon className="h-6 w-6" aria-hidden />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="kpi-value tabular-nums">{value} <span className="text-sm font-normal text-muted-foreground">เครื่อง</span></p>
        </div>
      </CardContent>
    </Card>
  );
}

export default async function AgentRolloutPage() {
  await requireCap("agent:read");
  const { covered, total, rows } = await getRolloutCoverage();
  const missingCount = total - covered;
  const percent = total > 0 ? Math.round((covered / total) * 100) : 100;

  return (
    <PageShell subnav={<AgentSubnav />} title="ความคืบหน้าติดตั้ง" subtitle="เครื่องคอมพิวเตอร์ที่ลง Agent แล้ว เทียบกับทั้งหมดในทะเบียน — เขียว = ติดตั้งแล้ว, แดง = ยังขาด">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <CoverageStat icon={MonitorCheck} label="ติดตั้งแล้ว" value={covered} tone="good" />
        <CoverageStat icon={MonitorX} label="ยังไม่ได้ติดตั้ง" value={missingCount} tone="bad" />
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-destructive/15"
        role="progressbar"
        aria-label="ความคืบหน้าการติดตั้ง Agent"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">ติดตั้งแล้ว {percent}% ของทั้งหมด {total} เครื่อง — คลิกการ์ด/แถวเพื่อดูรายละเอียดแต่ละเครื่อง</p>
      <RolloutCoverageTable data={rows} />
    </PageShell>
  );
}
