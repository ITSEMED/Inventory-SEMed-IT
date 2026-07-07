import { Boxes, AlertTriangle, Wallet, ArrowUpFromLine, Building2, Users } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";

export type StockIssueRow = {
  id: number;
  itemName: string;
  quantity: number;
  unit: string;
  issueType: "customer" | "internal" | null;
  recipient: string;
  createdAssetId: string | null;
  txnDate: string | Date;
};

export type StockStats = {
  totalItems: number;
  lowCount: number;
  inventoryValue: number;
  monthIssueCount: number;
  monthCustomer: number;
  monthInternal: number;
  recentIssues: StockIssueRow[];
};

function StatCard({ icon: Icon, label, value, sub, tone = "primary" }: {
  icon: typeof Boxes; label: string; value: string; sub?: string;
  tone?: "primary" | "amber" | "emerald" | "violet";
}) {
  const tones: Record<string, string> = {
    primary: "border-primary/20 bg-primary/[0.06] text-primary",
    amber: "border-amber-500/20 bg-amber-500/[0.06] text-amber-500",
    emerald: "border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-500",
    violet: "border-violet-500/20 bg-violet-500/[0.06] text-violet-500",
  };
  return (
    <div className="surface flex items-center gap-3 p-4">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] tracking-tight text-muted-foreground">{label}</p>
        <p className="font-manrope text-xl font-bold tabular-nums text-foreground">{value}</p>
        {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

export type StockLists = { all: StatItem[]; low: StatItem[]; value: StatItem[]; issues: StatItem[] };

export function StockDashboard({ stats, lists }: { stats: StockStats; lists: StockLists }) {
  return (
    <div className="mb-6 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatDetailDialog title="รายการทั้งหมดในคลัง" items={lists.all} footerHref="/stock" footerLabel="ไปหน้าคลัง">
          <StatCard icon={Boxes} label="รายการทั้งหมด" value={`${stats.totalItems}`} sub="ในคลัง" />
        </StatDetailDialog>
        <StatDetailDialog title="ใกล้หมด / หมด" items={lists.low} empty="ไม่มีรายการใกล้หมด">
          <StatCard icon={AlertTriangle} label="ใกล้หมด / หมด" value={`${stats.lowCount}`} sub="ต้องสั่งเพิ่ม" tone="amber" />
        </StatDetailDialog>
        <StatDetailDialog title="มูลค่าคงคลัง (เรียงมาก→น้อย)" items={lists.value}>
          <StatCard icon={Wallet} label="มูลค่าคงคลัง" value={formatCurrency(stats.inventoryValue)} tone="emerald" />
        </StatDetailDialog>
        <StatDetailDialog title="การเบิกจ่ายล่าสุด" items={lists.issues}>
          <StatCard icon={ArrowUpFromLine} label="เบิกออกเดือนนี้" value={`${stats.monthIssueCount}`}
            sub={`ในองค์กร ${stats.monthInternal} · ลูกค้า ${stats.monthCustomer}`} tone="violet" />
        </StatDetailDialog>
      </div>

      <div className="surface overflow-hidden">
        <div className="border-b border-border px-5 py-3">
          <p className="font-manrope text-sm font-semibold tracking-tight text-foreground">การเบิกจ่ายล่าสุด</p>
          <p className="text-[11px] tracking-tight text-muted-foreground">10 รายการล่าสุด</p>
        </div>
        <div className="divide-y divide-border">
          {stats.recentIssues.length === 0 ? (
            <p className="px-5 py-6 text-center text-xs text-muted-foreground">ยังไม่มีการเบิกจ่าย</p>
          ) : (
            stats.recentIssues.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${r.issueType === "customer" ? "border-sky-500/20 bg-sky-500/10 text-sky-500" : "border-emerald-500/20 bg-emerald-500/10 text-emerald-500"}`}>
                    {r.issueType === "customer" ? <Building2 className="h-3.5 w-3.5" /> : <Users className="h-3.5 w-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">
                      {r.itemName}
                      <span className="ml-1.5 font-normal text-muted-foreground">−{r.quantity} {r.unit}</span>
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {r.issueType === "customer" ? "ให้ลูกค้า" : "ใช้ในองค์กร"} · {r.recipient}
                      {r.createdAssetId && <span className="ml-1 font-mono text-primary/70">→ {r.createdAssetId}</span>}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[11px] text-muted-foreground">{formatDate(r.txnDate)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
