export const dynamic = "force-dynamic";
import Link from "next/link";
import { Wifi, WifiOff, ShieldAlert, ShieldX, KeyRound, Clock, History, ArrowRight, Monitor, DownloadCloud } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { requireCap } from "@/lib/actions/_session";
import { getAgentOverviewStats, getHeartbeatSeries72h } from "@/lib/agent-computers-query";
import { HeartbeatChart } from "@/components/agent-computers/heartbeat-chart";

function StatCard({ icon: Icon, label, value, tone }: { icon: typeof Wifi; label: string; value: number | string; tone?: "good" | "bad" }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone === "bad" ? "bg-destructive/10 text-destructive" : tone === "good" ? "bg-primary/10 text-primary" : "bg-primary/10 text-primary"}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="kpi-value tabular-nums">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ActionCard({ href, icon: Icon, label, hint, count }: { href: string; icon: typeof ShieldAlert; label: string; hint: string; count: number }) {
  const isZero = count === 0;
  return (
    <Link
      href={href}
      className={`group flex flex-col gap-2 rounded-xl border p-4 transition-all ${
        isZero ? "border-border bg-card/50" : "border-destructive/30 bg-destructive/5 hover:border-destructive/50"
      }`}
    >
      <div className="flex items-center justify-between">
        <Icon className={`h-4 w-4 ${isZero ? "text-muted-foreground" : "text-destructive"}`} />
        <span className={`kpi-value tabular-nums ${isZero ? "text-muted-foreground" : "text-destructive"}`}>{count}</span>
      </div>
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {!isZero && (
        <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-destructive">
          จัดการ <ArrowRight className="h-3 w-3" />
        </span>
      )}
    </Link>
  );
}

export default async function AgentComputersOverviewPage() {
  await requireCap("agent:read");
  const [stats, series] = await Promise.all([getAgentOverviewStats(), getHeartbeatSeries72h()]);

  return (
    <PageShell subnav={<AgentSubnav />} title="Agent Computers" subtitle="ภาพรวมระบบตรวจสอบเครื่องคอมพิวเตอร์ทั้งองค์กร"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-6 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <StatCard icon={Monitor} label="เครื่องทั้งหมด" value={stats.total} />
          <StatCard icon={Wifi} label="ออนไลน์" value={stats.online} tone="good" />
          <StatCard icon={WifiOff} label="ออฟไลน์" value={stats.offline} tone={stats.offline > 0 ? "bad" : undefined} />
        </div>

        <div>
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">ต้องดำเนินการ</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ActionCard href="/agent-computers/devices" icon={WifiOff} label="เครื่องเงียบผิดปกติ" hint={`ไม่มี heartbeat เกิน ${45} นาที`} count={stats.offline} />
            <ActionCard href="/agent-computers/devices" icon={ShieldX} label="ไม่มี EDR ติดตั้ง" hint="เครื่องที่ไม่พบ EDR" count={stats.edrMissing} />
            <ActionCard href="/agent-computers/devices" icon={ShieldAlert} label="พบซอฟต์แวร์ต้องสงสัย" hint="ตรงกับ blacklist keyword" count={stats.blacklistedSoftwareCount} />
            <ActionCard href="/agent-computers/devices" icon={KeyRound} label="Windows/Office ไม่แท้" hint="license ไม่ genuine" count={stats.licenseNotGenuineCount} />
            <ActionCard href="/agent-computers/devices" icon={Clock} label="ค้างแพตช์เกิน 60 วัน" hint="ไม่ได้อัปเดต Windows Update นาน" count={stats.stalePatchCount} />
            <ActionCard href="/agent-computers/changes" icon={History} label="การเปลี่ยนแปลงสำคัญ" hint="ระดับ critical ใน 7 วันล่าสุด" count={stats.criticalChangesLast7d} />
            <ActionCard href="/agent-computers/devices" icon={DownloadCloud} label="Agent เวอร์ชันเก่า" hint="ยังไม่อัปเดตเป็นเวอร์ชันล่าสุด" count={stats.agentOutdatedCount} />
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">เครื่องออนไลน์ย้อนหลัง 72 ชั่วโมง</CardTitle>
          </CardHeader>
          <CardContent>
            <HeartbeatChart data={series} />
          </CardContent>
        </Card>
    </PageShell>
  );
}
