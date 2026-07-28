import { CalendarRange, AlertTriangle, Inbox, PackageCheck } from "lucide-react";

export type LoanStats = {
  outstanding: number; // รับเครื่องไปแล้ว ยังไม่คืน และยังไม่เกินกำหนด
  overdue: number;     // รับเครื่องไปแล้ว เลยกำหนดคืน
  requested: number;   // คำขอจากฟอร์มสาธารณะ รออนุมัติ
  approved: number;    // อนุมัติแล้ว รอมารับเครื่อง
};

function StatCard({ icon: Icon, label, value, sub, tone = "primary" }: {
  icon: typeof CalendarRange; label: string; value: string; sub?: string;
  tone?: "primary" | "amber" | "red" | "emerald";
}) {
  const tones: Record<string, string> = {
    primary: "border-primary/20 bg-primary/[0.06] text-primary",
    amber: "border-amber-500/20 bg-amber-500/[0.06] text-amber-500",
    red: "border-red-500/20 bg-red-500/[0.06] text-red-500",
    emerald: "border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-500",
  };
  return (
    <div className="surface flex items-center gap-3 p-4">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${tones[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs tracking-tight text-muted-foreground">{label}</p>
        <p className="font-manrope text-xl font-bold tabular-nums text-foreground">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

/** แถบสรุปสถานะการยืม — เน้น "เกินกำหนดคืน" ที่เดิมไม่มีใครเห็นเลยจนของหายเงียบ */
export function LoanStatsCards({ stats }: { stats: LoanStats }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard icon={AlertTriangle} tone="red" label="เกินกำหนดคืน" value={`${stats.overdue}`}
        sub={stats.overdue > 0 ? "ต้องตามคืนด่วน" : "ไม่มีของค้าง"} />
      <StatCard icon={CalendarRange} tone="amber" label="กำลังยืมอยู่" value={`${stats.outstanding}`} sub="ยังไม่ถึงกำหนดคืน" />
      <StatCard icon={Inbox} tone="primary" label="คำขอรออนุมัติ" value={`${stats.requested}`} sub="จากฟอร์มสาธารณะ" />
      <StatCard icon={PackageCheck} tone="emerald" label="อนุมัติแล้ว รอมารับ" value={`${stats.approved}`} />
    </div>
  );
}
