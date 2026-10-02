import Link from "next/link";
import { AlertTriangle, CalendarClock, ClipboardList, Lock, Target } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { StatTile, STAT_TILE_ACCENTS } from "@/components/ui/stat-tile";
import { EmptyState } from "@/components/ui/empty-state";
import { requireAuth } from "@/lib/actions/_session";
import { formatKpiValue, judge, judgeYearSummary } from "@/lib/kpi/compute";
import { KPI_ROLE_ORDER, kpiRoleLabel, periodLabel, periodsOfYear } from "@/lib/kpi/definitions";
import { countPendingPeriods, listKpiYears, loadKpiYear, type KpiMetricYear } from "@/lib/kpi/load";
import { getConcerningMetrics, getPortfolioPassRateTrend } from "@/lib/kpi/portfolio";
import { KPI_STATUS_META, KpiStatusBadge } from "@/components/kpi/kpi-status";
import { KpiHeatCell } from "@/components/kpi/kpi-heat-cell";
import { KpiPortfolioTrendChart, KpiStatusDonut } from "@/components/kpi/lazy-charts";
import { buildKpiOverviewSpec } from "@/lib/export/report-specs";
import { PdfExportButton } from "@/components/reports/pdf-export-button";
import { KpiYearPicker } from "./year-picker";
import { cn, TH_TIME_ZONE } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function KpiOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const operator = await requireAuth();
  const sp = await searchParams;
  const years = await listKpiYears();
  const year = Number(sp.year) || years[0];
  const data = await loadKpiYear(year);
  const pending = countPendingPeriods(data);

  const all = data.metrics.flatMap((m) => m.periods.filter((p) => p.effective));
  const pass = all.filter((p) => p.status === "pass").length;
  const fail = all.filter((p) => p.status === "fail").length;
  const empty = all.filter((p) => p.status === "empty").length;
  const locked = all.filter((p) => p.locked).length;

  const months = periodsOfYear(year, "monthly");
  // จัดกลุ่มตาม KpiMetric.role — เดิมทุกข้อเป็น role="support" ก้อนเดียว ตอนนี้มี "programmer" (P1)
  // เพิ่มมาจากเฟส 2b ของโมดูล "งานสั่งทำ" (จะมี "graphic" ต่อในเฟส 3) ต้องแยกให้เห็นชัดว่าใครเป็นเจ้าของ
  // ตัวชี้วัดไหน ไม่งั้น KPI ของโปรแกรมเมอร์จะไปปนอยู่ในตารางเดียวกับของฝ่ายสนับสนุน IT
  const roleGroups = groupByRole(data.metrics);

  // เพิ่มตามที่ผู้ใช้เลือกผ่าน /grilling 2569-09-03 — ดูกติกาการนับเต็มที่ src/lib/kpi/portfolio.ts
  // ปฏิทินไทยเสมอ (Vercel รัน UTC) — ใช้บอกว่าเดือนไหน "ยังไม่จบ" ให้กราฟวาดเส้นประ
  const thNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const trendPoints = getPortfolioPassRateTrend(data, { year: thNow.getUTCFullYear(), month: thNow.getUTCMonth() + 1 });
  const concerning = getConcerningMetrics(data);

  // สรุป 1 แถวต่อตัวชี้วัด สำหรับปุ่ม "ส่งออก PDF ภาพรวม" — ผลรวมทั้งปี (m.summary.value) ตัดสิน
  // ผ่าน/ไม่ผ่านแบบเดียวกันหมดทุก cadence (judge ตรงๆ ไม่สนใจ targetScope) เพราะเป็นภาพรวม "ทั้งปี
  // ทำได้แค่ไหน" คนละความหมายกับสถานะรายงวดที่ตารางบนจอใช้ตัดสิน — ตัวเลขเดียวกับคอลัมน์ "รวมทั้งปี"
  // ที่แสดงอยู่แล้ว แค่แปลงเป็นผ่าน/ไม่ผ่านเพื่อสรุปในเอกสารหน้าเดียว
  const pdfSpec = buildKpiOverviewSpec({
    year,
    counts: { pass, fail, empty, locked },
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
    <PageShell
      title="ตัวชี้วัด KPI"
      subtitle={`ใบบันทึก KPI (FM-MR-16-1) · ปีงบ ${year + 543} · กรอก คำนวณ และส่งออกที่เดียว`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <KpiYearPicker years={years} current={year} />
        <div className="flex items-center gap-3">
          <PdfExportButton spec={pdfSpec} name={`kpi-overview-${year}`} label="ส่งออก PDF ภาพรวม" />
          <Link href="/settings/service-desk?tab=holidays" className="text-xs font-medium text-primary underline-offset-4 hover:underline">
            ตั้งเวลาทำการ / วันหยุดองค์กร
          </Link>
        </div>
      </div>

      {/* เตือนก่อนที่ตัวเลขจะผิดโดยไม่มีใครรู้ — ไม่คำนวณเงียบ ๆ แล้วให้ค่าที่เชื่อไม่ได้ */}
      {!data.holidaysConfigured && (
        <div className="surface flex items-start gap-2.5 border-warm/40 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warm" aria-hidden />
          <p className="min-w-0">
            <span className="font-semibold text-warm">ยังไม่ได้ตั้งวันหยุดของปี {year + 543}</span> — ตัวเลขที่คำนวณ
            จากเวลาทำการ (เช่น การแก้ปัญหาภายใน SLA) จะยังไม่หักวันหยุดนักขัตฤกษ์ออก{" "}
            <Link href="/settings/service-desk?tab=holidays" className="font-medium text-primary underline-offset-4 hover:underline">
              ตั้งวันหยุดที่นี่
            </Link>
          </p>
        </div>
      )}

      {pending.length > 0 && (
        <div className="surface flex items-start gap-2.5 p-4 text-sm">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-warm" aria-hidden />
          <div className="min-w-0">
            <p className="font-semibold">ยังไม่ได้กรอก {pending.reduce((n, p) => n + p.metrics.length, 0)} รายการ</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {pending
                .map((p) => `${periodLabel({ year, month: p.month }, p.cadence, { short: true })} (${p.metrics.length})`)
                .join(" · ")}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="ถึงเป้า" value={String(pass)} sub="งวดที่ผ่านเกณฑ์" icon={Target} accent={STAT_TILE_ACCENTS.primary} />
        <StatTile label="ไม่ถึงเป้า" value={String(fail)} sub="ต้องมีคำอธิบายในใบ" icon={AlertTriangle} accent={STAT_TILE_ACCENTS.red} />
        <StatTile label="ยังไม่กรอก" value={String(empty)} sub="งวดที่ถึงกำหนดแล้ว" icon={ClipboardList} accent={STAT_TILE_ACCENTS.amber} />
        <StatTile label="ส่งรายงานแล้ว" value={String(locked)} sub="ล็อกค่าที่รายงานไว้" icon={Lock} accent={STAT_TILE_ACCENTS.violet} />
      </div>

      {/* กราฟวิเคราะห์ — เสริม stat tile เดิม ไม่ได้แทนที่ (ตกลงกับผู้ใช้ 2569-09-03 ผ่าน /grilling) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <SectionCard title="แนวโน้ม % ผ่านเกณฑ์รวม (รายเดือน)">
          <KpiPortfolioTrendChart points={trendPoints} />
        </SectionCard>
        <SectionCard title="สัดส่วนสถานะทั้งปี">
          <KpiStatusDonut pass={pass} fail={fail} empty={empty} />
        </SectionCard>
      </div>

      {concerning.length > 0 && (
        <SectionCard title="จุดที่น่าเป็นห่วง">
          <p className="mb-3 text-xs text-muted-foreground">ตัวชี้วัดที่ไม่ถึงเป้าติดต่อกันตั้งแต่ 2 เดือนขึ้นไป (นับเฉพาะ KPI รายเดือน)</p>
          <ul className="space-y-2">
            {concerning.map((c) => (
              <li key={c.metricId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/25 bg-destructive/[0.04] px-3 py-2">
                <Link href={`/kpi/${c.metricKey}?year=${year}`} className="tap-target min-w-0 font-medium text-primary underline-offset-4 hover:underline">
                  <span className="block truncate">{c.metricName}</span>
                </Link>
                <span className="shrink-0 text-2xs font-semibold text-destructive">
                  ไม่ถึงเป้า {c.months.length} เดือนติดกัน ({c.months.map((m) => m.label).join(", ")})
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      {roleGroups.map(([role, roleMetrics]) => {
        const monthly = roleMetrics.filter((m) => m.metric.cadence === "monthly");
        const current = monthly.filter((m) => !isRetired(m.metric, data.now));
        const retired = monthly.filter((m) => isRetired(m.metric, data.now));
        const others = roleMetrics.filter((m) => m.metric.cadence !== "monthly");
        return (
          <div key={role} className="space-y-4">
            {/* หัวข้อกลุ่มแยกตามบทบาท — โผล่เฉพาะตอนมีมากกว่า 1 กลุ่มจริง (ตอนนี้เห็นเฉพาะกลุ่มที่มี
                ตัวชี้วัดอย่างน้อย 1 ข้อ ไม่โชว์กลุ่มว่างเปล่าให้สับสน) */}
            {roleGroups.length > 1 && (
              <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">{kpiRoleLabel(role)}</h2>
            )}

            <SectionCard title={`ภาพรวมรายเดือน ปี ${year + 543}`}>
              {monthly.length === 0 ? (
                <EmptyState title="ยังไม่มี KPI รายเดือน" description="เพิ่มได้ที่หน้าตั้งค่า KPI" />
              ) : (
                /* ตารางกว้าง 13 คอลัมน์ — ต้องเลื่อนแนวนอนบนมือถือ และตรึงคอลัมน์ชื่อไว้ซ้าย
                   ไม่งั้นเลื่อนไปดูเดือน ธ.ค. แล้วไม่รู้ว่าแถวไหนคือ KPI อะไร */
                <>
                  {current.length > 0 && <MonthlyTable rows={current} year={year} role={role} months={months} />}
                  {/* ชุดที่สิ้นสุดแล้ว (เช่น KPI เดิม 9 ข้อถึง ส.ค. 2569) พับไว้ล่าง — ไม่ให้ปนกับชุดที่ใช้อยู่ตอนนี้ (K8) */}
                  {retired.length > 0 && (
                    <details className="mt-4 rounded-xl border border-border">
                      <summary className="flex min-h-11 cursor-pointer items-center px-3 py-2 text-xs font-semibold text-muted-foreground">
                        ชุดเดิมที่สิ้นสุดแล้ว ({retired.length} ตัวชี้วัด) — กางดู
                      </summary>
                      <div className="px-2 pb-3">
                        <MonthlyTable rows={retired} year={year} role={role} months={months} />
                      </div>
                    </details>
                  )}
                </>
              )}
              <div className="mt-3 flex flex-wrap gap-3 text-2xs text-muted-foreground">
                {(["pass", "fail", "empty", "annual_target", "unavailable", "future"] as const).map((s) => (
                  <span key={s} className="inline-flex items-center gap-1.5">
                    <span className={cn("h-2.5 w-2.5 rounded-sm", KPI_STATUS_META[s].dot)} aria-hidden />
                    {KPI_STATUS_META[s].label}
                  </span>
                ))}
                <span className="inline-flex items-center gap-1.5">🔒 ส่งรายงานแล้ว</span>
              </div>
            </SectionCard>

            {others.length > 0 && (
              <SectionCard title="รายไตรมาส / รายปี">
                <ul className="divide-y divide-border">
                  {others.map((m) => (
                    <li key={m.metric.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <Link
                          href={`/kpi/${m.metric.key}?year=${year}`}
                          className="tap-target block font-medium text-primary underline-offset-4 hover:underline"
                        >
                          <span className="block truncate">{m.metric.name}</span>
                        </Link>
                        <span className="text-2xs text-muted-foreground">
                          {m.metric.cadence === "quarterly" ? "รายไตรมาส" : "รายปี"}
                          {m.metric.targetText ? ` · เป้า ${m.metric.targetText}` : ""}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {m.periods
                          .filter((p) => p.effective)
                          .map((p) => (
                            <span
                              key={p.period.month}
                              className={cn(
                                "rounded-md border px-2 py-0.5 text-2xs font-semibold",
                                KPI_STATUS_META[p.status].className
                              )}
                            >
                              {periodLabel(p.period, m.metric.cadence, { short: true })}:{" "}
                              {formatKpiValue(p.value, m.metric.unit)}
                            </span>
                          ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </SectionCard>
            )}
          </div>
        );
      })}
    </PageShell>
  );
}

/** จัดกลุ่มตาม role ตามลำดับ KPI_ROLE_ORDER — role ที่ไม่มีตัวชี้วัดเลยไม่ต้องแสดง (ไม่โชว์กลุ่มว่าง) */
function groupByRole(metrics: KpiMetricYear[]): [string, KpiMetricYear[]][] {
  const byRole = new Map<string, KpiMetricYear[]>();
  for (const m of metrics) {
    const list = byRole.get(m.metric.role) ?? [];
    list.push(m);
    byRole.set(m.metric.role, list);
  }
  const known = KPI_ROLE_ORDER.filter((r) => byRole.has(r)).map((r): [string, KpiMetricYear[]] => [r, byRole.get(r)!]);
  const unknown = [...byRole.keys()].filter((r) => !KPI_ROLE_ORDER.includes(r)).map((r): [string, KpiMetricYear[]] => [r, byRole.get(r)!]);
  return [...known, ...unknown];
}

/** ตารางสถานะรายเดือนของกลุ่ม KPI ชุดหนึ่ง — แยกเป็นฟังก์ชันเพื่อเรียกซ้ำสำหรับ "ชุดปัจจุบัน" กับ "ชุดเดิมที่สิ้นสุดแล้ว" */
function MonthlyTable({ rows, year, role, months }: { rows: KpiMetricYear[]; year: number; role: string; months: ReturnType<typeof periodsOfYear> }) {
  return (
                <div className="overflow-x-auto">
  <table className="w-full min-w-[52rem] border-collapse text-sm">
    <caption className="sr-only">สถานะ KPI รายเดือนของปี {year + 543} — {kpiRoleLabel(role)}</caption>
    <thead>
      <tr>
        <th scope="col" className="sticky left-0 z-10 bg-card px-3 py-2 text-left text-xs font-semibold text-muted-foreground">
          ตัวชี้วัด
        </th>
        {months.map((p) => (
          <th key={p.month} scope="col" className="px-1 py-2 text-center text-2xs font-semibold text-muted-foreground">
            {periodLabel(p, "monthly", { short: true })}
          </th>
        ))}
        <th scope="col" className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">
          รวมทั้งปี
        </th>
      </tr>
    </thead>
    <tbody>
      {rows.map((m) => (
        <tr key={m.metric.id} className="border-t border-border">
          <th scope="row" className="sticky left-0 z-10 max-w-[15rem] bg-card px-3 py-2 text-left font-medium">
            <Link
              href={`/kpi/${m.metric.key}?year=${year}`}
              className="tap-target block text-primary underline-offset-4 hover:underline"
            >
              <span className="block truncate">{m.metric.name}</span>
            </Link>
            {m.metric.targetText && (
              <span className="block truncate text-2xs font-normal text-muted-foreground">
                เป้า {m.metric.targetText}
              </span>
            )}
          </th>
          {m.periods.map((p) => {
                  const meta = KPI_STATUS_META[p.status];
                  return (
                    <td key={p.period.month} className="px-1 py-2 text-center">
                      {p.effective ? (
                        <KpiHeatCell
                          className={meta.className}
                          glyph={meta.glyph}
                          locked={p.locked}
                          periodLabel={periodLabel(p.period, "monthly")}
                          statusLabel={meta.label}
                          valueText={p.value != null ? formatKpiValue(p.value, m.metric.unit) : null}
                          href={`/kpi/${m.metric.key}?year=${year}`}
                        />
                      ) : (
                        // นอกช่วงที่ KPI ข้อนี้บังคับใช้ (ปี 2569 มี KPI สองชุด — เก่าถึง ส.ค. ใหม่ตั้งแต่ ก.ย.)
                        <span className="text-muted-foreground/40" title="ไม่ได้บังคับใช้ในงวดนี้">
                          ·
                        </span>
                      )}
                    </td>
                  );
                })}
          <td className="px-3 py-2 text-right font-semibold tabular-nums">
            {/* KPI ที่เป้าจริงเป็นรายปี (targetScope: "year") — งวดรายเดือนไม่เคยถูก
                ตัดสินผ่าน/ไม่ผ่าน มีแค่ยอดรวมทั้งปีตรงนี้ที่ตัดสินจริง แสดง badge แทน
                ตัวเลขเปล่าให้เห็นผลได้ทันทีโดยไม่ต้องคลิกเข้าไปหน้ารายละเอียด */}
            {m.metric.targetScope === "year" ? (
              <div className="flex items-center justify-end gap-1.5">
                <span>{formatKpiValue(m.summary.value, m.metric.unit)}</span>
                <KpiStatusBadge
                  status={judgeYearSummary(
                    { targetValue: m.metric.targetValue, direction: m.metric.direction },
                    m.summary.value,
                  )}
                />
              </div>
            ) : (
              formatKpiValue(m.summary.value, m.metric.unit)
            )}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
</div>
  );
}

/** KPI ที่สิ้นสุดบังคับใช้ไปแล้วก่อนเดือนปัจจุบัน (เทียบเวลาไทย) — ไม่มีวันสิ้นสุด = ยังใช้อยู่ */
function isRetired(m: { effectiveToYear: number | null; effectiveToMonth: number | null }, now: Date): boolean {
  if (m.effectiveToYear == null) return false;
  const th = new Date(now.getTime() + 7 * 3600_000);
  return m.effectiveToYear * 12 + (m.effectiveToMonth ?? 12) < th.getUTCFullYear() * 12 + (th.getUTCMonth() + 1);
}
