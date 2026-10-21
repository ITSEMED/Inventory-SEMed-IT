import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { formatKpiValue, judge, judgeYearSummary } from "@/lib/kpi/compute";
import { kpiRoleLabel, periodLabel } from "@/lib/kpi/definitions";
import { listKpiYears, loadKpiYear } from "@/lib/kpi/load";
import { getConcerningMetrics, getPortfolioPassRateTrend } from "@/lib/kpi/portfolio";
import { countKpiCells, kpiCode, type KpiOverviewRow } from "@/lib/kpi/overview-view.pure";
import { KPI_STATUS_META } from "@/components/kpi/kpi-status";
import { NxKpiOverview } from "@/components/kpi/nx-kpi-overview";
import type { NxKpiPoint } from "@/components/kpi/nx-kpi-chart";
import { buildKpiOverviewSpec } from "@/lib/export/report-specs";
import { TH_TIME_ZONE } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function KpiOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const denied = await viewGate("kpi:view");
  if (denied) return denied;
  const operator = await requireAuth();
  const sp = await searchParams;
  const years = await listKpiYears();
  const year = Number(sp.year) || years[0];
  const [data, canAdmin] = await Promise.all([loadKpiYear(year), hasCap("kpi:admin")]);

  // แถวของหน้าจอ — ค่าที่ส่งลง client เป็นข้อความ/ตัวเลขล้วน (ไม่มี Date) · จัดกลุ่มตามบทบาทและพับชุดที่สิ้นสุดแล้วทำที่ฝั่งจอ
  const rows: KpiOverviewRow[] = data.metrics.map((m) => ({
    id: m.metric.id,
    key: m.metric.key,
    code: kpiCode(m.metric.key),
    name: m.metric.name,
    role: m.metric.role,
    cadence: m.metric.cadence,
    targetText: m.metric.targetText,
    auto: m.metric.autoSourceKey != null,
    retired: isRetired(m.metric, data.now),
    totalText: formatKpiValue(m.summary.value, m.metric.unit),
    // KPI ที่เป้าจริงเป็นรายปี (targetScope: "year") — งวดรายเดือนไม่เคยถูกตัดสิน มีแค่ยอดรวมทั้งปีที่ตัดสินจริง
    yearStatus:
      m.metric.targetScope === "year"
        ? judgeYearSummary({ targetValue: m.metric.targetValue, direction: m.metric.direction }, m.summary.value)
        : null,
    cells: m.periods.map((p) => ({
      month: p.period.month,
      label: periodLabel(p.period, m.metric.cadence),
      short: periodLabel(p.period, m.metric.cadence, { short: true }),
      status: p.status,
      effective: p.effective,
      locked: p.locked,
      valueText: p.value != null ? formatKpiValue(p.value, m.metric.unit) : null,
    })),
  }));
  const counts = countKpiCells(rows);

  // กติกาการนับอยู่ที่ src/lib/kpi/portfolio.ts (ตกลงกับผู้ใช้ 2569-09-03)
  // ปฏิทินไทยเสมอ (Vercel รัน UTC) — ใช้บอกว่าเดือนไหน "ยังไม่จบ" ให้กราฟวาดเส้นประ
  const thNow = new Date(data.now.getTime() + 7 * 60 * 60 * 1000);
  const trendPoints = getPortfolioPassRateTrend(data, { year: thNow.getUTCFullYear(), month: thNow.getUTCMonth() + 1 });
  const concerning = getConcerningMetrics(data);
  const trend: NxKpiPoint[] = trendPoints.map((t) => ({
    label: t.label,
    v: t.passRate,
    part: t.inProgress,
    tip: t.passRate == null ? undefined : `${t.label}: ${t.passRate}% (ผ่าน ${t.pass} · ไม่ผ่าน ${t.fail} · ยังไม่กรอก ${t.empty})${t.inProgress ? " — เดือนนี้ยังไม่จบ" : ""}`,
  }));

  // สรุป 1 แถวต่อตัวชี้วัด สำหรับปุ่ม "ส่งออก PDF ภาพรวม" — ผลรวมทั้งปี (m.summary.value) ตัดสิน
  // ผ่าน/ไม่ผ่านแบบเดียวกันหมดทุก cadence (judge ตรงๆ ไม่สนใจ targetScope) เพราะเป็นภาพรวม "ทั้งปี
  // ทำได้แค่ไหน" คนละความหมายกับสถานะรายงวดที่ตารางบนจอใช้ตัดสิน
  const pdfSpec = buildKpiOverviewSpec({
    year,
    counts,
    trend: trendPoints.filter((t): t is typeof t & { passRate: number } => t.passRate != null).map((t) => ({ label: t.label, passRate: t.passRate })),
    concerning: concerning.map((c) => ({
      name: c.metricName,
      detail: `ไม่ถึงเป้า ${c.months.length} เดือนติดกัน (${c.months.map((m) => m.label).join(", ")})`,
    })),
    rows: data.metrics.map((m) => {
      const status = judge({ targetValue: m.metric.targetValue, direction: m.metric.direction }, m.summary.value);
      const meta = KPI_STATUS_META[status];
      return {
        role: kpiRoleLabel(m.metric.role),
        name: m.metric.name,
        target: m.metric.targetText ?? "—",
        total: formatKpiValue(m.summary.value, m.metric.unit),
        statusLabel: meta.label,
        tone: status === "pass" ? "ok" : status === "fail" ? "critical" : status === "empty" ? "warn" : undefined,
      };
    }),
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date()),
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
  });

  return (
    <PageShell title="ตัวชี้วัด KPI" subtitle={`ใบบันทึก KPI (FM-MR-16-1) · ปีงบ ${year + 543}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxKpiOverview year={year} years={years} rows={rows} trend={trend} holidaysConfigured={data.holidaysConfigured} pdfSpec={pdfSpec} canAdmin={canAdmin} />
        </div>
      </div>
    </PageShell>
  );
}

/** KPI ที่สิ้นสุดบังคับใช้ไปแล้วก่อนเดือนปัจจุบัน (เทียบเวลาไทย) — ไม่มีวันสิ้นสุด = ยังใช้อยู่ */
function isRetired(m: { effectiveToYear: number | null; effectiveToMonth: number | null }, now: Date): boolean {
  if (m.effectiveToYear == null) return false;
  const th = new Date(now.getTime() + 7 * 3600_000);
  return m.effectiveToYear * 12 + (m.effectiveToMonth ?? 12) < th.getUTCFullYear() * 12 + (th.getUTCMonth() + 1);
}
