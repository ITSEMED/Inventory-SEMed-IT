import { TH_TIME_ZONE } from "@/lib/utils";
export const dynamic = "force-dynamic";

import Link from "next/link";
import { PageShell } from "@/components/layout/page-shell";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { requireCap, getOperator } from "@/lib/actions/_session";
import { getLifecycleReport } from "@/lib/lifecycle/report";
import { ForecastChart } from "@/components/lifecycle/forecast-chart-lazy";
import { LifecycleTable } from "@/components/lifecycle/lifecycle-table";
import { buildLifecycleSpec } from "@/lib/export/report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

export default async function LifecycleReportPage() {
  await requireCap("asset:update");
  const [report, operator] = await Promise.all([getLifecycleReport(), getOperator()]);
  const pdfSpec = report.ok ? buildLifecycleSpec(report, {
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  }) : null;

  return (
    <PageShell title="ค่าเสื่อม & แผนเปลี่ยนเครื่อง" subtitle="มูลค่าคงเหลือ ต้นทุนรวมต่อเครื่อง และปีงบที่ควรตั้งงบเปลี่ยน"
      // ระยะห่างเดิมของหน้านี้ต่างจากมาตรฐาน (space-y-4) — คงไว้ก่อนเพื่อไม่ให้หน้าตาเปลี่ยนพร้อมการกวาด
      className="space-y-7 p-4 md:p-6">
      <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="w-fit" />
      {pdfSpec && (
        <div className="flex justify-end"><PdfExportButton spec={pdfSpec} name="lifecycle-report" /></div>
      )}
      {!report.ok ? (
        <Card className="p-5 text-sm text-destructive">โหลดรายงานไม่สำเร็จ: {report.error}</Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="p-5"><p className="text-xs text-muted-foreground">จำนวนเครื่อง</p><p className="kpi-value font-manrope tabular-nums">{report.totals.assetCount.toLocaleString()}</p></Card>
            <Card className="p-5"><p className="text-xs text-muted-foreground">มูลค่าคงเหลือรวม</p><p className="kpi-value font-manrope tabular-nums">{baht(report.totals.totalBookValue)}</p></Card>
            <Card className="p-5"><p className="text-xs text-muted-foreground">TCO รวม</p><p className="kpi-value font-manrope tabular-nums">{baht(report.totals.totalTco)}</p></Card>
          </div>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">แผนเปลี่ยนเครื่องต่อปีงบ</h2>
              <Link href="/budget/planning" className="text-xs text-primary hover:underline">ไปวางแผนงบ →</Link>
            </div>
            <Card className="p-5"><ForecastChart data={report.forecastByYear} /></Card>
            {report.forecastByYear.length > 0 && (
              <Card className="p-5">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">ปีงบ</th>
                        <th className="py-2 pr-3 text-right font-medium">จำนวนเครื่อง</th>
                        <th className="py-2 text-right font-medium">งบประมาณ (บาท)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.forecastByYear.map((f) => (
                        <tr key={f.fiscalYearBE} className="border-b border-border/50">
                          <td className="py-2 pr-3 tabular-nums text-foreground">{f.fiscalYearBE}</td>
                          <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">{f.count.toLocaleString()}</td>
                          <td className="py-2 text-right tabular-nums text-foreground">{baht(f.estimatedCost)}</td>
                        </tr>
                      ))}
                      <tr className="font-semibold">
                        <td className="py-2 pr-3">รวม</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{report.forecastByYear.reduce((s, f) => s + f.count, 0).toLocaleString()}</td>
                        <td className="py-2 text-right tabular-nums">{baht(report.forecastByYear.reduce((s, f) => s + f.estimatedCost, 0))}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-2xs text-muted-foreground">ปีงบปัจจุบันรวมเครื่องที่เกินอายุใช้งานแล้วด้วย · งบประมาณ = ประมาณการจากราคาซื้อเดิม</p>
              </Card>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">รายเครื่อง</h2>
            <Card className="p-5"><LifecycleTable rows={report.rows} /></Card>
          </section>
        </>
      )}
    </PageShell>
  );
}
