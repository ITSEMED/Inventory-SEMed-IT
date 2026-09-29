import { TH_TIME_ZONE } from "@/lib/utils";
import { notFound } from "next/navigation";
import { CalendarDays, Inbox } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { SectionCard } from "@/components/ui/section-card";
import { requireAuth } from "@/lib/actions/_session";
import { loadKpiYear } from "@/lib/kpi/load";
import { findAutoSource, periodLabel } from "@/lib/kpi/definitions";
import { formatKpiValue, judge } from "@/lib/kpi/compute";
import { KPI_STATUS_META, KpiStatusBadge } from "@/components/kpi/kpi-status";
import { buildKpiRecordsSpec } from "@/lib/export/report-specs";
import { ORG, type Tone } from "@/lib/export/pdf-theme";
import { KpiRecordsTable } from "../kpi-records-table";
import { RecordsToolbar } from "./records-toolbar";

export const dynamic = "force-dynamic";

/** เพดานแถวต่องวดในหน้านี้ — ใบซ่อม IT ทั้งปีอาจหลักพันแถว หน้า force-dynamic เดียวจะหนักเกินไป
 *  ถ้าเกิน ให้ใช้ปุ่ม CSV แทน (ดึงครบทุกแถว) — ตามแบบเดียวกับเพดานของ /incidents (take: 500)
 *  ใช้เพดานเดียวกันกับ PDF ด้วย (ตัวสร้าง PDF มี timeout 45 วินาทีในตัว) */
const MAX_ROWS_PER_PERIOD = 300;

/** KpiStatus → Tone ของ PDF — ใช้เฉพาะการ์ด "ค่ารวมทั้งปี" (สถานะอื่นๆ อย่าง no_target/annual_target
 *  ไม่มีสีที่สื่อความหมายชัดเจนเป็น ok/warn/critical จึงปล่อย undefined = สีกลาง) */
function yearToneOf(status: ReturnType<typeof judge>): Tone | undefined {
  if (status === "pass") return "ok";
  if (status === "fail") return "critical";
  if (status === "empty") return "warn";
  return undefined;
}

export default async function KpiRecordsReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ metricKey: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const operator = await requireAuth();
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

  // ── ข้อมูลสำหรับ PDF (buildKpiRecordsSpec) ── คำนวณที่นี่ทั้งหมด ไฟล์ report-specs.ts ไม่ import
  // จาก src/lib/kpi/ เอง (ดูเหตุผลในคอมเมนต์ของ buildKpiRecordsSpec)
  const counts = { pass: 0, fail: 0, empty: 0 };
  for (const p of periods) {
    if (p.status === "pass") counts.pass++;
    else if (p.status === "fail") counts.fail++;
    else if (p.status === "empty") counts.empty++;
  }
  const yearStatus = judge({ targetValue: metricYear.metric.targetValue, direction: metricYear.metric.direction }, metricYear.summary.value);
  const trend = periods
    .filter((p) => p.value != null)
    .map((p) => ({ label: periodLabel(p.period, metricYear.metric.cadence), value: p.value as number }));

  const periodTables = periods.map((p) => {
    const records = p.records ?? [];
    const shown = records.slice(0, MAX_ROWS_PER_PERIOD);
    const meta = KPI_STATUS_META[p.status];
    const monthLabel = `${periodLabel(p.period, metricYear.metric.cadence)} ${year + 543}`;
    const valueText = formatKpiValue(p.value, metricYear.metric.unit);
    const truncatedNote = records.length > MAX_ROWS_PER_PERIOD ? ` (แสดง ${MAX_ROWS_PER_PERIOD} จาก ${records.length} รายการ — ใช้ CSV เพื่อดูครบ)` : "";
    return {
      heading: `${monthLabel} — ${meta.label}${p.value != null ? ` (${valueText})` : ""}${truncatedNote}`,
      columns: ["รายการ", "ผล", ...columns],
      // "รายการ" คือรหัสใบยาว ๆ ไม่มีช่องว่างให้ตัดคำ (เช่น "RQ-20260903-0001") — น้ำหนัก flex เท่ากัน
      // ทุกคอลัมน์ (ค่าเริ่มต้นถ้าไม่ส่ง colFlex) แคบเกินไปจนตัวอักษรล้นทับคอลัมน์ถัดไป (บั๊กจริงที่เจอ
      // ตอนตรวจ PDF จริง 2569-09-07) ให้คอลัมน์แรกกว้างกว่าเพื่อนเสมอ ไม่ผูกกับชื่อคอลัมน์ที่มาจาก
      // source.recordColumns เพราะแต่ละ KPI มีชุดคอลัมน์ไม่เท่ากัน (ทำงานได้กับทุก metricKey)
      colFlex: [1.8, 1.2, ...columns.map(() => 1.3)],
      rows: shown.map((r) => [r.label, r.outcomeLabel, ...r.cells.map((c) => c ?? "—")]),
    };
  });

  const pdfSpec = buildKpiRecordsSpec({
    year,
    metricName: metricYear.metric.name,
    yearSummaryValue: formatKpiValue(metricYear.summary.value, metricYear.metric.unit),
    yearSummaryTone: yearToneOf(yearStatus),
    targetText: metricYear.metric.targetText ?? undefined,
    counts,
    trend,
    periodTables,
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  });

  return (
    <PageShell title={`รายการ — ${metricYear.metric.name}`} subtitle={`ปี ${year + 543} · ${ORG}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink href={`/kpi/${metricKey}?year=${year}`} label="กลับหน้าตัวชี้วัด" className="w-fit" />
        <RecordsToolbar
          metricName={metricYear.metric.name}
          columns={columns}
          periods={periods.map((p) => ({
            label: periodLabel(p.period, metricYear.metric.cadence),
            records: (p.records ?? []).map((r) => ({ ...r, cells: r.cells })),
          }))}
          pdfSpec={pdfSpec}
          pdfName={`kpi-records-${metricKey}-${year}`}
        />
      </div>

      <div className="space-y-4">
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
                  {p.status === "future" || p.status === "not_effective" ? meta.label : "ไม่มีรายการในงวดนี้"}
                </div>
              ) : (
                <div className="space-y-2">
                  {records.length > MAX_ROWS_PER_PERIOD && (
                    <p className="text-2xs text-warm">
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
