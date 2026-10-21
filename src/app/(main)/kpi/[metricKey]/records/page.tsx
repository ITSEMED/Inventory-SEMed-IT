import { TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAuth } from "@/lib/actions/_session";
import { loadKpiYear } from "@/lib/kpi/load";
import { findAutoSource, periodLabel } from "@/lib/kpi/definitions";
import { formatKpiValue, judge } from "@/lib/kpi/compute";
import { KPI_STATUS_META } from "@/components/kpi/kpi-status";
import { kpiCode } from "@/lib/kpi/overview-view.pure";
import { buildKpiRecordsSpec } from "@/lib/export/report-specs";
import { ORG, type Tone } from "@/lib/export/pdf-theme";
import { NxKpiRecords } from "./nx-kpi-records";
import { viewGate } from "@/components/layout/require-view";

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
  searchParams: Promise<{ year?: string; m?: string }>;
}) {
  const denied = await viewGate("kpi:view");
  if (denied) return denied;
  const operator = await requireAuth();
  const { metricKey } = await params;
  const sp = await searchParams;

  // ปีปัจจุบันตามเวลาไทย (Vercel เป็น UTC — คืนวันที่ 31 ธ.ค. หลัง 17:00 น. ยังได้ปีเก่า)
  const data = await loadKpiYear(Number(sp.year) || Number(todayISOInThailand().slice(0, 4)), { metricKey, withRecords: true });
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
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxKpiRecords
            metricKey={metricKey}
            metricName={metricYear.metric.name}
            code={kpiCode(metricKey)}
            year={year}
            columns={columns}
            periods={periods.map((p) => ({
              month: p.period.month,
              label: periodLabel(p.period, metricYear.metric.cadence),
              short: periodLabel(p.period, metricYear.metric.cadence, { short: true }),
              status: p.status,
              statusLabel: KPI_STATUS_META[p.status].label,
              valueText: formatKpiValue(p.value, metricYear.metric.unit),
              extras: (p.extras ?? []).map((x) => ({ key: x.key, label: x.label, value: x.value })),
              records: p.records ?? [],
            }))}
            pdfSpec={pdfSpec}
            pdfName={`kpi-records-${metricKey}-${year}`}
            maxPerPeriod={MAX_ROWS_PER_PERIOD}
            initialMonth={Number(sp.m) || null}
          />
        </div>
      </div>
    </PageShell>
  );
}
