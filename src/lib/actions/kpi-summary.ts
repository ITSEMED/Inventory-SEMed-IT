"use server";
import { TH_TIME_ZONE } from "@/lib/utils";

import { requireAuth } from "./_session";
import { loadKpiYear, type KpiMetricYear } from "@/lib/kpi/load";
import { findAutoSource, periodLabel, type KpiCadence } from "@/lib/kpi/definitions";
import { formatKpiValue, judge, judgeYearSummary } from "@/lib/kpi/compute";
import { KPI_STATUS_META } from "@/components/kpi/kpi-status";
import { buildKpiSummarySpec, type PreparedBy } from "@/lib/export/report-specs";
import type { Tone } from "@/lib/export/pdf-theme";

/**
 * รายงานสรุปราย KPI (PDF) — "เอกสารประกอบภายใน" แยกจากปุ่ม "พิมพ์ PDF (ทับแม่แบบ)" ของ FM-MR-16-1
 * (ดูคอมเมนต์เต็มที่ buildKpiSummarySpec ใน report-specs.ts) ใช้ได้กับทุก KPI รวมตัวที่กรอกมือ
 * (ไม่มี autoSourceKey) — แค่ไม่มีตารางสาเหตุ/ภาคผนวกให้เพราะไม่มี records อ้างอิง
 *
 * withAppendix ควบคุมว่าจะ loadKpiYear ด้วย withRecords:true ไหม (แพง — format วันที่ทุกช่องของทุกใบ
 * ทั้งปี) ผู้ใช้เลือกได้ผ่านสวิตช์ "แนบรายการทั้งปี" ที่ปุ่มส่งออก ค่าเริ่มต้นเปิด
 */

const CADENCE_LABEL: Record<KpiCadence, string> = { monthly: "ทุกเดือน", quarterly: "ทุกไตรมาส", yearly: "ทุกสิ้นปี" };

/** เพดานแถวต่องวดในภาคผนวก — ค่าเดียวกับหน้า /kpi/[metricKey]/records (ดูเหตุผลที่นั่น) */
const MAX_ROWS_PER_PERIOD = 300;

function yearToneOf(status: ReturnType<typeof judge>): Tone | undefined {
  if (status === "pass") return "ok";
  if (status === "fail") return "critical";
  if (status === "empty") return "warn";
  return undefined;
}

function effectiveText(m: {
  effectiveFromYear: number | null;
  effectiveFromMonth: number | null;
  effectiveToYear: number | null;
  effectiveToMonth: number | null;
}): string {
  const from = m.effectiveFromYear ? `${m.effectiveFromMonth ?? 1}/${m.effectiveFromYear + 543}` : null;
  const to = m.effectiveToYear ? `${m.effectiveToMonth ?? 12}/${m.effectiveToYear + 543}` : null;
  if (!from && !to) return "ทุกงวด";
  if (from && to) return `${from} – ${to}`;
  return from ? `ตั้งแต่ ${from}` : `ถึง ${to}`;
}

// ⚠️ ห้าม import ReportSpec จาก "@/lib/export/report-document" เข้ามาที่ไฟล์นี้โดยตรง (แม้เป็น
// import type ก็ตาม) — report-document.tsx เป็น "use client" ที่ import @react-pdf/renderer เต็มตัว
// พบจริงว่าทำให้ Next dev worker ของทั้งเส้นทาง /kpi/[metricKey]/* พังหมด (500 ทุกหน้าย่อยรวม
// records/page.tsx ที่ไม่ได้แก้เลย) ใช้ ReturnType ของ buildKpiSummarySpec แทน (คนละไฟล์ ไม่ใช่ client)
export async function getKpiSummarySpec(input: {
  year: number;
  metricKey: string;
  withAppendix: boolean;
}): Promise<{ success: boolean; error?: string; spec?: ReturnType<typeof buildKpiSummarySpec>; filename?: string }> {
  const operator = await requireAuth();
  try {
    const data = await loadKpiYear(input.year, { metricKey: input.metricKey, withRecords: input.withAppendix });
    const entry: KpiMetricYear | undefined = data.metrics.find((m) => m.metric.key === input.metricKey);
    if (!entry) return { success: false, error: "ไม่พบตัวชี้วัดนี้" };

    const { metric, summary } = entry;
    const year = data.year;
    const periods = entry.periods.filter((p) => p.effective);
    const source = findAutoSource(metric.autoSourceKey);

    const counts = { pass: 0, fail: 0, empty: 0 };
    for (const p of periods) {
      if (p.status === "pass") counts.pass++;
      else if (p.status === "fail") counts.fail++;
      else if (p.status === "empty") counts.empty++;
    }

    const yearStatus =
      metric.targetScope === "year"
        ? judgeYearSummary({ targetValue: metric.targetValue, direction: metric.direction }, summary.value)
        : judge({ targetValue: metric.targetValue, direction: metric.direction }, summary.value);

    const trend = periods
      .filter((p) => p.value != null)
      .map((p) => ({ label: periodLabel(p.period, metric.cadence, { short: true }), value: p.value as number }));

    const detailRows = [
      { label: "วัตถุประสงค์", value: metric.objective ?? "—" },
      { label: "ดัชนีชี้วัด (KPI)", value: metric.indicator ?? "—" },
      { label: "วิธีคำนวณ", value: metric.formula ?? "—" },
      { label: "ค่าเป้าหมาย", value: metric.targetText ?? "—" },
      { label: "รอบรายงาน", value: CADENCE_LABEL[metric.cadence] },
      { label: "ช่วงที่บังคับใช้", value: effectiveText(metric) },
      { label: "ผู้ตรวจสอบ/รับรอง", value: metric.verifierName ?? "—" },
      { label: "ผู้อนุมัติ", value: [metric.approverName, metric.approverTitle].filter(Boolean).join(" · ") || "—" },
    ];

    const periodTable = {
      heading: "ผลรายงวด",
      columns: ["งวด", ...metric.inputs.map((i) => i.label), "ค่า KPI", "สถานะ", "ข้อมูลประกอบ"],
      colFlex: [1, ...metric.inputs.map(() => 1), 1, 1, 2],
      rows: periods.map((p) => [
        `${periodLabel(p.period, metric.cadence)} ${year + 543}`,
        ...metric.inputs.map((i) => (p.inputs[i.key] == null ? "—" : String(p.inputs[i.key]))),
        formatKpiValue(p.value, metric.unit),
        KPI_STATUS_META[p.status].label,
        (p.extras ?? []).map((x) => `${x.label} ${x.value}`).join(" · ") || "—",
      ]),
    };

    const failedPeriods = periods.filter((p) => p.status === "fail");
    const reasonTable =
      failedPeriods.length > 0
        ? {
            heading: "สาเหตุและการแก้ไข (เฉพาะงวดที่ไม่ถึงเป้า)",
            columns: ["งวด", "สาเหตุที่ไม่ถึงเป้า", "สาเหตุราก", "การแก้ไข", "ผู้รับผิดชอบ", "สถานะการแก้ไข"],
            rows: failedPeriods.map((p) => [
              `${periodLabel(p.period, metric.cadence)} ${year + 543}`,
              p.note?.reasonNotMet ?? p.reason ?? "—",
              p.note?.rootCause ?? "—",
              p.note?.correctiveAction ?? "—",
              p.note?.owner ?? "—",
              p.note?.fixStatus ?? "—",
            ]),
          }
        : undefined;

    let appendixTables: { heading: string; columns: string[]; rows: string[][]; colFlex?: number[] }[] | undefined;
    if (input.withAppendix && source?.recordColumns) {
      const columns = [...source.recordColumns];
      appendixTables = periods.map((p) => {
        const records = p.records ?? [];
        const shown = records.slice(0, MAX_ROWS_PER_PERIOD);
        const meta = KPI_STATUS_META[p.status];
        const monthLabel = `${periodLabel(p.period, metric.cadence)} ${year + 543}`;
        const valueText = formatKpiValue(p.value, metric.unit);
        const truncatedNote = records.length > MAX_ROWS_PER_PERIOD ? ` (แสดง ${MAX_ROWS_PER_PERIOD} จาก ${records.length} รายการ — ใช้หน้า "ดูรายการทั้งปี" เพื่อดูครบ)` : "";
        return {
          heading: `${monthLabel} — ${meta.label}${p.value != null ? ` (${valueText})` : ""}${truncatedNote}`,
          columns: ["รายการ", "ผล", ...columns],
          colFlex: [1.8, 1.2, ...columns.map(() => 1.3)],
          rows: shown.map((r) => [r.label, r.outcomeLabel, ...r.cells.map((c) => c ?? "—")]),
        };
      });
    }

    const spec = buildKpiSummarySpec({
      year,
      metricName: metric.name,
      cadenceLabel: CADENCE_LABEL[metric.cadence],
      targetText: metric.targetText ?? undefined,
      detailRows,
      yearSummaryValue: formatKpiValue(summary.value, metric.unit),
      yearSummaryTone: yearToneOf(yearStatus),
      counts,
      trend,
      periodTable,
      reasonTable,
      appendixTables,
      generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
      preparedBy: (operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined) as PreparedBy | undefined,
    });

    return { success: true, spec, filename: `รายงานสรุป-${metric.name}-${year + 543}` };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "สร้างรายงานไม่สำเร็จ" };
  }
}
