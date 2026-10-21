import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAuth } from "@/lib/actions/_session";
import { formatKpiValue } from "@/lib/kpi/compute";
import { findAutoSource, kpiRoleLabel, periodLabel } from "@/lib/kpi/definitions";
import { listKpiYears, loadKpiYear } from "@/lib/kpi/load";
import { kpiCode } from "@/lib/kpi/overview-view.pure";
import { loadPresentRequests } from "@/lib/kpi/present-stats";
import type { PresentMetric } from "@/lib/kpi/present-view.pure";
import { NxKpiPresent } from "@/components/kpi/present/nx-kpi-present";
import { TH_TIME_ZONE } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/**
 * โหมดนำเสนอ KPI ประจำเดือน — เปิดจากปุ่ม "นำเสนอ" บน /kpi และบนใบ KPI ทุกข้อ (?k=<คีย์> เปิดมาที่สไลด์ของข้อนั้น)
 * อ่านอย่างเดียว · ตัวเลข KPI มาจาก loadKpiYear() ชุดเดียวกับ /kpi · สถิติคำร้องมาจาก loadPresentRequests() (ข้อมูลประกอบ)
 * นำเสนอเฉพาะ KPI รายเดือน (รายไตรมาส/รายปีไม่มีงวดของ "เดือนนี้" ให้เล่า)
 */
export default async function KpiPresentPage({ searchParams }: { searchParams: Promise<{ year?: string; m?: string; k?: string }> }) {
  const denied = await viewGate("kpi:view");
  if (denied) return denied;
  const operator = await requireAuth();
  const sp = await searchParams;
  const years = await listKpiYears();
  const year = Number(sp.year) || years[0];
  const [data, requests] = await Promise.all([loadKpiYear(year), loadPresentRequests(year)]);

  // ค่าที่ส่งลง client เป็นข้อความ/ตัวเลขล้วน (ไม่มี Date)
  const metrics: PresentMetric[] = data.metrics
    .filter((m) => m.metric.cadence === "monthly")
    .map((m) => ({
      key: m.metric.key,
      code: kpiCode(m.metric.key),
      name: m.metric.name,
      role: m.metric.role,
      roleLabel: kpiRoleLabel(m.metric.role),
      unit: m.metric.unit,
      direction: m.metric.direction,
      targetValue: m.metric.targetValue,
      targetText: m.metric.targetText,
      yearTarget: m.metric.targetScope === "year",
      valueMode: m.metric.valueMode,
      auto: m.metric.autoSourceKey != null,
      hasRecords: findAutoSource(m.metric.autoSourceKey)?.recordColumns != null,
      indicator: m.metric.indicator,
      inputs: m.metric.inputs.map((i) => ({ key: i.key, label: i.label })),
      totalText: formatKpiValue(m.summary.value, m.metric.unit),
      periods: m.periods.filter((p) => p.effective).map((p) => ({
        month: p.period.month,
        label: periodLabel(p.period, "monthly"),
        short: periodLabel(p.period, "monthly", { short: true }),
        status: p.status,
        value: p.value,
        valueText: formatKpiValue(p.value, m.metric.unit),
        inputs: p.inputs,
        extras: (p.extras ?? []).filter((e) => e.value !== 0).map((e) => ({ label: e.label, value: e.value, hint: e.hint })),
        note: p.note
          ? { cause: p.note.reasonNotMet ?? p.note.rootCause, fix: p.note.correctiveAction, owner: p.note.owner, due: p.note.dueDate, remark: p.note.remark }
          : null,
        recordCount: p.recordCount ?? 0,
      })),
    }))
    .filter((m) => m.periods.length > 0);

  // "เดือนนี้" คิดฝั่ง server ตามเวลาไทย (Vercel รัน UTC) — ค่าเริ่มต้นของการนำเสนอ = เดือนล่าสุดที่จบแล้ว
  const th = new Date(data.now.getTime() + 7 * 60 * 60 * 1000);
  const nowYear = th.getUTCFullYear(), nowMonth = th.getUTCMonth() + 1;
  const maxMonth = year < nowYear ? 12 : year === nowYear ? nowMonth : 1;
  const inProgressMonth = year === nowYear ? nowMonth : null;
  const initialKey = metrics.some((m) => m.key === sp.k) ? sp.k! : null;
  let initialMonth = Math.min(maxMonth, Math.max(1, Number(sp.m) || (year === nowYear ? Math.max(1, nowMonth - 1) : maxMonth)));
  // เปิดจากใบของข้อที่ไม่ได้บังคับใช้ในเดือนเริ่มต้น (เช่น ชุดเดิมที่สิ้นสุดแล้ว) → ไปที่งวดล่าสุดของข้อนั้นแทน
  const asked = initialKey ? metrics.find((m) => m.key === initialKey) : undefined;
  if (asked && !sp.m && !asked.periods.some((p) => p.month === initialMonth)) {
    const last = asked.periods.filter((p) => p.month <= maxMonth).at(-1);
    if (last) initialMonth = last.month;
  }

  const monthNames = {
    full: Array.from({ length: 12 }, (_, i) => periodLabel({ year, month: i + 1 }, "monthly")),
    short: Array.from({ length: 12 }, (_, i) => periodLabel({ year, month: i + 1 }, "monthly", { short: true })),
  };

  return (
    <PageShell title="นำเสนอ KPI" subtitle={`สรุปผลตัวชี้วัดประจำเดือน · ปี ${year + 543}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxKpiPresent
            year={year}
            metrics={metrics}
            requests={requests}
            initialMonth={initialMonth}
            maxMonth={maxMonth}
            inProgressMonth={inProgressMonth}
            initialKey={initialKey}
            presenter={operator.name ?? null}
            dateText={new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "long" }).format(data.now)}
            exitHref={initialKey ? `/kpi/${initialKey}?year=${year}` : `/kpi?year=${year}`}
            monthNames={monthNames}
            fontVars={nxFontVars}
          />
        </div>
      </div>
    </PageShell>
  );
}
