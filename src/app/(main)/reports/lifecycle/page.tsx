import { TH_TIME_ZONE } from "@/lib/utils";
export const dynamic = "force-dynamic";

import Link from "@/components/ui/link";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxPdfActions } from "@/components/reports/nx-report-toolbar";
import "@/components/repairs/nx-repair-report.css";
import { requireCap, getOperator } from "@/lib/actions/_session";
import { getLifecycleReport } from "@/lib/lifecycle/report";
import { ForecastChart } from "@/components/lifecycle/forecast-chart-lazy";
import { LifecycleTable } from "@/components/lifecycle/lifecycle-table";
import { buildLifecycleSpec } from "@/lib/export/report-specs";

const baht = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

export default async function LifecycleReportPage() {
  await requireCap("asset:update");
  const [report, operator] = await Promise.all([getLifecycleReport(), getOperator()]);
  const pdfSpec = report.ok ? buildLifecycleSpec(report, {
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  }) : null;

  return (
    <ReportPage
      title="ค่าเสื่อม & แผนเปลี่ยนเครื่อง" subtitle="มูลค่าคงเหลือ ต้นทุนรวมต่อเครื่อง และปีงบที่ควรตั้งงบเปลี่ยน"
      sub={report.ok ? `${report.totals.assetCount.toLocaleString()} เครื่อง · มูลค่าคงเหลือ ต้นทุนรวมต่อเครื่อง และปีงบที่ควรตั้งงบเปลี่ยน` : "โหลดรายงานไม่สำเร็จ"}
      actions={pdfSpec ? <NxPdfActions pdfSpec={pdfSpec} pdfName="lifecycle-report" /> : undefined}
    >
      {!report.ok ? (
        <section className="nx-card nx-still nxrt-pad"><p className="nxrt-err">โหลดรายงานไม่สำเร็จ: {report.error}</p></section>
      ) : (
        <>
          <div className="nxdm-tiles">
            <div className="nx-card nx-still nxdm-tile"><h3>จำนวนเครื่อง</h3><strong>{report.totals.assetCount.toLocaleString()}<span>เครื่อง</span></strong></div>
            <div className="nx-card nx-still nxdm-tile"><h3>มูลค่าคงเหลือรวม</h3><strong>{baht(report.totals.totalBookValue)}<span>บาท</span></strong></div>
            <div className="nx-card nx-still nxdm-tile"><h3>TCO รวม</h3><strong>{baht(report.totals.totalTco)}<span>บาท</span></strong><small>ราคาซื้อ + ค่าซ่อม + ค่าวัสดุ</small></div>
          </div>

          <section className="nxdm-sec">
            <h2>แผนเปลี่ยนเครื่องต่อปีงบ<Link className="nxr-btn" href="/budget/planning">ไปวางแผนงบ</Link></h2>
            <div className="nx-card nx-still nxrt-pad"><ForecastChart data={report.forecastByYear} /></div>
            {report.forecastByYear.length > 0 && (
              <div className="nx-card nx-still nxrt-tblc">
                <table className="nxrt-tbl">
                  <thead>
                    <tr><th>ปีงบ</th><th className="r">จำนวนเครื่อง</th><th className="r">งบประมาณ (บาท)</th></tr>
                  </thead>
                  <tbody>
                    {report.forecastByYear.map((f) => (
                      <tr key={f.fiscalYearBE}>
                        <td className="nw">ปีงบ {f.fiscalYearBE}</td>
                        <td className="r" data-l="จำนวนเครื่อง">{f.count.toLocaleString()}</td>
                        <td className="r" data-l="งบประมาณ (บาท)">{baht(f.estimatedCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>รวม</td>
                      <td className="r" data-l="จำนวนเครื่อง">{report.forecastByYear.reduce((s, f) => s + f.count, 0).toLocaleString()}</td>
                      <td className="r" data-l="งบประมาณ (บาท)">{baht(report.forecastByYear.reduce((s, f) => s + f.estimatedCost, 0))}</td>
                    </tr>
                  </tfoot>
                </table>
                <p className="nxdm-note" style={{ padding: "12px 22px" }}>ปีงบปัจจุบันรวมเครื่องที่เกินอายุใช้งานแล้วด้วย · งบประมาณ = ประมาณการจากราคาซื้อเดิม</p>
              </div>
            )}
          </section>

          <section className="nxdm-sec">
            <h2>รายเครื่อง<span>{report.rows.length.toLocaleString()} เครื่อง</span></h2>
            <div className="nx-card nx-still nxrt-tblc"><LifecycleTable rows={report.rows} /></div>
          </section>
        </>
      )}
    </ReportPage>
  );
}
