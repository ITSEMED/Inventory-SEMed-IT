import { Wrench, ShieldCheck, PackageCheck, Wallet, Clock, AlertTriangle } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";

export type RepairStats = {
  active: number;
  claimsActive: number;
  returnedThisMonth: number;
  totalCost: number;
  overdue: number;
  avgDays: number | null;
  byCategory: { name: string; count: number }[];
};

export type RepairLists = {
  active: StatItem[];
  claims: StatItem[];
  overdue: StatItem[];
  returned: StatItem[];
  costed: StatItem[];
};

function Card({ icon: Icon, label, value, sub, tone }: {
  icon: typeof Wrench; label: string; value: string; sub?: string;
  tone: "amber" | "sky" | "emerald" | "violet" | "red";
}) {
  const tones: Record<string, string> = {
    amber: "border-amber-500/20 bg-amber-500/[0.06] text-amber-500",
    sky: "border-sky-500/20 bg-sky-500/[0.06] text-sky-500",
    emerald: "border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-500",
    violet: "border-violet-500/20 bg-violet-500/[0.06] text-violet-500",
    red: "border-red-500/20 bg-red-500/[0.06] text-red-500",
  };
  return (
    <div className="surface flex items-center gap-3 p-4">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tones[tone]}`}><Icon className="h-5 w-5" /></div>
      <div className="min-w-0">
        <p className="text-xs tracking-tight text-muted-foreground">{label}</p>
        <p className="font-manrope text-xl font-bold tabular-nums text-foreground">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

export function RepairsDashboard({ stats, lists }: { stats: RepairStats; lists: RepairLists }) {
  const maxCat = Math.max(1, ...stats.byCategory.map((c) => c.count));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatDetailDialog title="กำลังซ่อม / รอส่ง" items={lists.active} footerHref="/repairs" footerLabel="ไปหน้างานซ่อม">
          <Card icon={Wrench} label="กำลังซ่อม / รอส่ง" value={`${stats.active}`} tone="amber" />
        </StatDetailDialog>
        <StatDetailDialog title="เคลมประกัน (ค้าง)" items={lists.claims} footerHref="/repairs">
          <Card icon={ShieldCheck} label="เคลมประกัน (ค้าง)" value={`${stats.claimsActive}`} tone="sky" />
        </StatDetailDialog>
        <StatDetailDialog title="เกินกำหนดคืน" items={lists.overdue} empty="ไม่มีงานเกินกำหนด">
          <Card icon={AlertTriangle} label="เกินกำหนดคืน" value={`${stats.overdue}`} sub="เลยวันคาดว่าได้คืน" tone="red" />
        </StatDetailDialog>
        <StatDetailDialog title="รับคืนเดือนนี้" items={lists.returned}>
          <Card icon={PackageCheck} label="รับคืนเดือนนี้" value={`${stats.returnedThisMonth}`} tone="emerald" />
        </StatDetailDialog>
        <StatDetailDialog title="รายการที่มีค่าซ่อม" items={lists.costed}>
          <Card icon={Wallet} label="ค่าซ่อมสะสม" value={formatCurrency(stats.totalCost)} tone="violet" />
        </StatDetailDialog>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* avg time */}
        <div className="surface flex items-center gap-4 p-5">
          <Clock className="h-8 w-8 text-primary" />
          <div>
            <p className="text-xs text-muted-foreground">เวลาซ่อมเฉลี่ย</p>
            <p className="font-manrope text-2xl font-bold text-foreground">{stats.avgDays != null ? `${stats.avgDays} วัน` : "—"}</p>
            <p className="text-xs text-muted-foreground">จากส่งซ่อม → รับคืน</p>
          </div>
        </div>
        {/* by category */}
        <div className="surface p-5">
          <p className="mb-3 text-xs font-semibold text-foreground">งานซ่อมค้างตามประเภทอุปกรณ์</p>
          {stats.byCategory.length === 0 ? (
            <p className="text-xs text-muted-foreground">ไม่มีงานค้าง</p>
          ) : (
            <div className="space-y-2">
              {stats.byCategory.map((c) => (
                <div key={c.name} className="flex items-center gap-2 text-xs">
                  <span className="w-32 shrink-0 truncate text-muted-foreground">{c.name}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/40">
                    <div className="h-full rounded-full bg-amber-500" style={{ width: `${(c.count / maxCat) * 100}%` }} />
                  </div>
                  <span className="w-6 text-right font-semibold tabular-nums text-foreground">{c.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
