import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { requireAuth } from "@/lib/actions/_session";
import { loadKpiYear } from "@/lib/kpi/load";
import { findAutoSource, periodLabel } from "@/lib/kpi/definitions";
import { formatKpiValue } from "@/lib/kpi/compute";
import { ORG } from "@/lib/export/pdf-theme";
import { KpiRecordsTable } from "../kpi-records-table";
import { RecordsToolbar } from "./records-toolbar";

export const dynamic = "force-dynamic";

/** เพดานแถวต่องวดในหน้านี้ — ใบซ่อม IT ทั้งปีอาจหลักพันแถว หน้า force-dynamic เดียวจะหนักเกินไป
 *  ถ้าเกิน ให้ใช้ปุ่ม CSV แทน (ดึงครบทุกแถว) — ตามแบบเดียวกับเพดานของ /incidents (take: 500) */
const MAX_ROWS_PER_PERIOD = 300;

export default async function KpiRecordsReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ metricKey: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  await requireAuth();
  const { metricKey } = await params;
  const sp = await searchParams;

  const data = await loadKpiYear(Number(sp.year) || new Date().getUTCFullYear(), { metricKey, withRecords: true });
  const metricYear = data.metrics.find((m) => m.metric.key === metricKey);
  if (!metricYear) notFound();

  const source = findAutoSource(metricYear.metric.autoSourceKey);
  if (!source || !source.recordColumns) notFound();
  const columns = [...source.recordColumns];

  const year = data.year;
  // ตัดงวดที่ไม่บังคับใช้ทิ้งตั้งแต่ต้น — ตรงกับที่ summarizeYear() ใช้ตัดสินยอดรวม (load.ts)
  const periods = metricYear.periods.filter((p) => p.effective);

  return (
    <PageShell title={`รายการ — ${metricYear.metric.name}`} subtitle={`ปี ${year + 543} · ${ORG}`}>
      <style media="print">{`@page { size: A4 landscape; margin: 12mm; }`}</style>
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <BackLink href={`/kpi/${metricKey}?year=${year}`} label="กลับหน้าตัวชี้วัด" className="w-fit" />
        <RecordsToolbar
          metricName={metricYear.metric.name}
          columns={columns}
          periods={periods.map((p) => ({
            label: periodLabel(p.period, metricYear.metric.cadence),
            records: (p.records ?? []).map((r) => ({ ...r, cells: r.cells })),
          }))}
        />
      </div>

      <div className="print-root space-y-6">
        <div className="print-only space-y-1 text-sm">
          <p className="font-semibold">{metricYear.metric.name}</p>
          <p className="text-xs text-muted-foreground">
            ปี {year + 543} · {ORG}
          </p>
        </div>

        {periods.map((p) => {
          const records = p.records ?? [];
          const shown = records.slice(0, MAX_ROWS_PER_PERIOD);
          return (
            <section key={p.period.month} id={`p${p.period.month}`} className="space-y-2">
              <h2 className="avoid-break text-sm font-semibold text-foreground">
                {periodLabel(p.period, metricYear.metric.cadence)} {year + 543}
              </h2>
              <p className="text-xs text-muted-foreground">
                ค่า KPI: {formatKpiValue(p.value, metricYear.metric.unit)}
                {p.extras?.map((x) => (
                  <span key={x.key}>
                    {" · "}
                    {x.label}: {x.value}
                  </span>
                ))}
              </p>
              {records.length === 0 ? (
                <p className="text-xs text-muted-foreground">ไม่มีรายการในงวดนี้</p>
              ) : (
                <>
                  {records.length > MAX_ROWS_PER_PERIOD && (
                    <p className="no-print text-2xs text-warm">
                      แสดง {MAX_ROWS_PER_PERIOD} จาก {records.length} รายการ — ใช้ปุ่ม CSV เพื่อดูครบ
                    </p>
                  )}
                  <KpiRecordsTable columns={columns} records={shown} printMode />
                </>
              )}
            </section>
          );
        })}
      </div>
    </PageShell>
  );
}
