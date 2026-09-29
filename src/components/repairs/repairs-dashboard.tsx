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
    amber: "border-warm/20 bg-warm/[0.06] text-warm",
    sky: "border-violet/20 bg-violet/[0.06] text-violet",
    emerald: "border-primary/20 bg-primary/[0.06] text-primary",
    violet: "border-violet/20 bg-violet/[0.06] text-violet",
    red: "border-destructive/20 bg-destructive/[0.06] text-destructive",
  };
  return (
    // มือถือวาง 2 คอลัมน์ → ไอคอนอยู่บนข้อความ (แนวนอนเหลือที่ให้ข้อความแค่ ~75px ที่จอ 360px)
    // มือถือ: ย่อเหลือป้าย+ตัวเลข (ซ่อนไอคอน) ให้ใบซ่อมที่กำลังทำขึ้นจอแรก — จอ sm ขึ้นไปเหมือนเดิม
    <div className="surface flex h-full flex-col items-start gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3 sm:p-4">
      <div className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border sm:flex ${tones[tone]}`}><Icon className="h-5 w-5" /></div>
      <div className="min-w-0">
        <p className="text-xs tracking-tight text-muted-foreground">{label}</p>
        <p className="font-manrope text-xl font-bold tabular-nums text-foreground">{value}</p>
        {sub && <p className="hidden text-xs text-muted-foreground sm:block">{sub}</p>}
      </div>
    </div>
  );
}

export function RepairsDashboard({ stats, lists }: { stats: RepairStats; lists: RepairLists }) {
  const maxCat = Math.max(1, ...stats.byCategory.map((c) => c.count));
  return (
    <div className="max-sm:contents sm:space-y-4">
      {/* การ์ดใบสุดท้ายที่ตกเป็นเศษแถว (5 ใบ ÷ 2 คอลัมน์) กินเต็มแถวบนมือถือ ไม่ลอยอยู่ครึ่งแถวคนเดียว */}
      <div className="grid grid-cols-2 gap-2 max-sm:order-1 sm:gap-3 lg:grid-cols-5 max-sm:[&>button:last-child:nth-child(odd)]:col-span-2">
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

      <div className="grid grid-cols-1 gap-4 max-sm:order-3 lg:grid-cols-2">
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
                    <div className="h-full rounded-full bg-warm" style={{ width: `${(c.count / maxCat) * 100}%` }} />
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
