export const dynamic = "force-dynamic";
import Link from "next/link";
import { Wifi, WifiOff, ShieldAlert, ShieldX, KeyRound, Clock, History, ArrowRight, Monitor, DownloadCloud, Building2, Layers, Sparkles, MonitorCog } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { AgentSubnav } from "@/components/layout/module-subnavs";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { requireCap } from "@/lib/actions/_session";
import { getAgentOverviewStats, getHeartbeatSeries72h, getAgentFleetSummary } from "@/lib/agent-computers-query";
import { HeartbeatChart } from "@/components/agent-computers/heartbeat-chart";

const OFFLINE_TIER_META = {
  offline_under_24h: { label: "ออฟไลน์ <24 ชม." },
  offline_24_48h: { label: "ออฟไลน์ 24-48 ชม." },
  offline_48_72h: { label: "ออฟไลน์ 48-72 ชม." },
  offline_over_72h: { label: "ออฟไลน์ >72 ชม." },
} as const;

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
  const [stats, series, fleet] = await Promise.all([getAgentOverviewStats(), getHeartbeatSeries72h(), getAgentFleetSummary()]);
  const maxWindowsCount = Math.max(1, ...fleet.windowsVersions.map((g) => g.count));

  const offlineTierKeys: (keyof typeof OFFLINE_TIER_META)[] = ["offline_under_24h", "offline_24_48h", "offline_48_72h", "offline_over_72h"];
  const toStatItems = (refs: { id: number; hostname: string }[]): StatItem[] =>
    refs.slice().sort((a, b) => a.hostname.localeCompare(b.hostname)).map((d) => ({ id: d.id, primary: d.hostname, href: `/agent-computers/${d.id}` }));

  return (
    <PageShell subnav={<AgentSubnav />} title="Agent Computers" subtitle="ภาพรวมระบบตรวจสอบเครื่องคอมพิวเตอร์ทั้งองค์กร"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-6 p-4 md:p-6">
        {/* KPI แถวบน — เพิ่มยี่ห้อ/รุ่น/เพิ่มใหม่ 48ชม. เป็นแค่ตัวเลขสรุป (ไม่มี drill-down ตามที่ตกลง) */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard icon={Monitor} label="เครื่องทั้งหมด" value={stats.total} />
          <StatCard icon={Building2} label="ยี่ห้อ (Manufacturer)" value={fleet.manufacturerCount} />
          <StatCard icon={Layers} label="รุ่น (Model)" value={fleet.modelCount} />
          <StatCard icon={Sparkles} label="เพิ่มใหม่ 48 ชม." value={fleet.newIn48h} tone={fleet.newIn48h > 0 ? "good" : undefined} />
        </div>

        {/* สถานะออนไลน์แบบละเอียด — online เดียวกับ threshold 45 นาทีทั่วระบบ ที่เหลือแบ่งตาม offlineTierOf */}
        <div>
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">สถานะเครื่อง</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatDetailDialog title="เครื่องออนไลน์" items={toStatItems(fleet.offlineTierDevices.online)} empty="ไม่มีเครื่องออนไลน์ตอนนี้">
              <StatCard icon={Wifi} label="ออนไลน์" value={fleet.offlineTierCounts.online} tone="good" />
            </StatDetailDialog>
            {offlineTierKeys.map((tier) => {
              const count = fleet.offlineTierCounts[tier];
              return (
                <StatDetailDialog key={tier} title={OFFLINE_TIER_META[tier].label} items={toStatItems(fleet.offlineTierDevices[tier])} empty="ไม่มีเครื่องในกลุ่มนี้">
                  <Card>
                    <CardContent className="flex items-center gap-3 p-4">
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${count > 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"}`}>
                        <WifiOff className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">{OFFLINE_TIER_META[tier].label}</p>
                        <p className="kpi-value tabular-nums">{count}</p>
                      </div>
                    </CardContent>
                  </Card>
                </StatDetailDialog>
              );
            })}
          </div>
        </div>

        {/* Windows แยกตามเวอร์ชัน — กด block เพื่อดูรายชื่อเครื่องที่ใช้เวอร์ชันนั้น (StatDetailDialog เดียวกับ /repairs) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5 text-sm"><MonitorCog className="h-4 w-4 text-primary" /> Windows แยกตามเวอร์ชัน</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {fleet.windowsVersions.length === 0 ? (
              <p className="text-sm text-muted-foreground">ยังไม่มีเครื่องที่รายงาน OS เข้ามา</p>
            ) : (
              fleet.windowsVersions.map((g) => {
                return (
                  <StatDetailDialog key={g.osName} title={g.osName} items={toStatItems(g.devices)} footerHref="/agent-computers/devices" footerLabel="ดูรายการเครื่องทั้งหมด">
                    <div className="rounded-xl border border-border p-3 transition-colors hover:border-primary/40 hover:bg-muted/20">
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate font-medium text-foreground">{g.osName}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-foreground">{g.count}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted/40">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(g.count / maxWindowsCount) * 100}%` }} />
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-2xs text-muted-foreground">
                        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-primary" /> ออนไลน์ {g.online}</span>
                        <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" /> ออฟไลน์ {g.offline}</span>
                      </div>
                    </div>
                  </StatDetailDialog>
                );
              })
            )}
            {fleet.unknownOsCount > 0 && (
              <p className="pt-1 text-2xs text-muted-foreground">อีก {fleet.unknownOsCount} เครื่องยังไม่มีข้อมูล OS (รอ full scan ครั้งแรก)</p>
            )}
          </CardContent>
        </Card>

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
