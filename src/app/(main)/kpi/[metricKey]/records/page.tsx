import { notFound } from "next/navigation";
import { CalendarDays, Inbox } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { SectionCard } from "@/components/ui/section-card";
import { requireAuth } from "@/lib/actions/_session";
import { loadKpiYear } from "@/lib/kpi/load";
import { findAutoSource, periodLabel } from "@/lib/kpi/definitions";
import { formatKpiValue } from "@/lib/kpi/compute";
import { KPI_STATUS_META, KpiStatusBadge } from "@/components/kpi/kpi-status";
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
    <PageShell title={`รายการ — ${metricYear.metric.name}`} subtitle={`ปี ${year + 543} · ${ORG}`} printOwnHeader>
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

      <div className="print-root space-y-4">
        {/* หัวรายงานฉบับพิมพ์เท่านั้น — TopBar ปกติซ้ำเนื้อหานี้อยู่แล้วแต่ถูกซ่อนตอนพิมพ์ (printOwnHeader
            ที่ PageShell ด้านบน) ให้หัวกระดาษชุดนี้เป็นชุดเดียวที่ขึ้นบนกระดาษจริง */}
        <div className="print-only space-y-1 text-sm">
          <p className="font-semibold">{metricYear.metric.name}</p>
          <p className="text-xs text-muted-foreground">
            ปี {year + 543} · {ORG}
          </p>
        </div>

        {periods.map((p) => {
          const records = p.records ?? [];
          const shown = records.slice(0, MAX_ROWS_PER_PERIOD);
          const meta = KPI_STATUS_META[p.status];
          return (
            <SectionCard
              key={p.period.month}
              title={
                <span id={`p${p.period.month}`} className="scroll-mt-20">
                  {periodLabel(p.period, metricYear.metric.cadence)} {year + 543}
                </span>
              }
              icon={<CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden />}
              actions={
                <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
                  <KpiStatusBadge status={p.status} />
                  <span className="font-semibold tabular-nums text-foreground">
                    {formatKpiValue(p.value, metricYear.metric.unit)}
                  </span>
                  {p.extras?.map((x) => (
                    <span key={x.key} className="whitespace-nowrap">
                      {x.label}: {x.value}
                    </span>
                  ))}
                </div>
              }
            >
              {records.length === 0 ? (
                <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-5 text-xs text-muted-foreground">
                  <Inbox className="h-4 w-4 shrink-0" aria-hidden />
                  {meta.label === "ยังไม่ถึงงวด" || meta.label === "ไม่ได้บังคับใช้"
                    ? meta.label
                    : "ไม่มีรายการในงวดนี้"}
                </div>
              ) : (
                <div className="space-y-2">
                  {records.length > MAX_ROWS_PER_PERIOD && (
                    <p className="no-print text-2xs text-warm">
                      แสดง {MAX_ROWS_PER_PERIOD} จาก {records.length} รายการ — ใช้ปุ่ม CSV เพื่อดูครบ
                    </p>
                  )}
                  <KpiRecordsTable columns={columns} records={shown} />
                </div>
              )}
            </SectionCard>
          );
        })}
      </div>
    </PageShell>
  );
}
