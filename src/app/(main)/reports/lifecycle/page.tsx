export const dynamic = "force-dynamic";

import Link from "next/link";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/actions/_session";
import { getLifecycleReport } from "@/lib/lifecycle/report";
import { ForecastChart } from "@/components/lifecycle/forecast-chart";
import { LifecycleTable } from "@/components/lifecycle/lifecycle-table";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

export default async function LifecycleReportPage() {
  await requireStaff();
  const report = await getLifecycleReport();

  return (
    <div className="flex flex-col">
      <TopBar title="ค่าเสื่อม & แผนเปลี่ยนเครื่อง" subtitle="มูลค่าคงเหลือ ต้นทุนรวมต่อเครื่อง และปีงบที่ควรตั้งงบเปลี่ยน" />
      <div className="flex-1 space-y-7 p-6">
        {!report.ok ? (
          <Card className="rounded-[22px] p-5 text-sm text-red-400">โหลดรายงานไม่สำเร็จ: {report.error}</Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Card className="rounded-[22px] p-5"><p className="text-xs text-muted-foreground">จำนวนเครื่อง</p><p className="font-manrope text-2xl font-bold tabular-nums">{report.totals.assetCount.toLocaleString()}</p></Card>
              <Card className="rounded-[22px] p-5"><p className="text-xs text-muted-foreground">มูลค่าคงเหลือรวม</p><p className="font-manrope text-2xl font-bold tabular-nums">{baht(report.totals.totalBookValue)}</p></Card>
              <Card className="rounded-[22px] p-5"><p className="text-xs text-muted-foreground">TCO รวม</p><p className="font-manrope text-2xl font-bold tabular-nums">{baht(report.totals.totalTco)}</p></Card>
            </div>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">แผนเปลี่ยนเครื่องต่อปีงบ</h2>
                <Link href="/budget/planning" className="text-xs text-primary hover:underline">ไปวางแผนงบ →</Link>
              </div>
              <Card className="rounded-[22px] p-5"><ForecastChart data={report.forecastByYear} /></Card>
            </section>

            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">รายเครื่อง</h2>
              <Card className="rounded-[22px] p-5"><LifecycleTable rows={report.rows} /></Card>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
