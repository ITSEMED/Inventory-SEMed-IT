import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { formatDateTime } from "@/lib/utils";
import { loadKpiYear, listKpiYears } from "@/lib/kpi/load";
import { findAutoSource, periodLabel } from "@/lib/kpi/definitions";
import { judgeYearSummary } from "@/lib/kpi/compute";
import { NxKpiSheet, type PeriodRow } from "./nx-kpi-sheet";
import { kpiCode } from "@/lib/kpi/overview-view.pure";
import { isGeminiConfigured } from "@/lib/gemini";
import { getNameMap } from "@/lib/user-names.server";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const CADENCE_LABEL = { monthly: "ทุกเดือน", quarterly: "ทุกไตรมาส", yearly: "ทุกสิ้นปี" } as const;

export default async function KpiMetricPage({
  params,
  searchParams,
}: {
  params: Promise<{ metricKey: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const denied = await viewGate("kpi:view");
  if (denied) return denied;
  await requireAuth();
  const { metricKey } = await params;
  const sp = await searchParams;
  const years = await listKpiYears();
  const year = Number(sp.year) || years[0];

  const aiEnabled = isGeminiConfigured();
  const [data, canWrite, canAdmin, pdfTemplate] = await Promise.all([
    loadKpiYear(year, { metricKey }),
    hasCap("kpi:update"),
    hasCap("kpi:admin"),
    // มีแม่แบบ FM-MR-16-1 วางตำแหน่งช่องไว้แล้วหรือยัง — โผล่ปุ่ม "พิมพ์ PDF" เฉพาะตอนพร้อมใช้จริง
    prisma.kpiFormTemplate.findFirst({ where: { fields: { some: {} } }, select: { id: true } }),
  ]);
  const entry = data.metrics[0];
  if (!entry) notFound();

  const { metric, periods, summary } = entry;

  // ประวัติการพิมพ์ PDF ของปีนี้ — สำเนาทุกครั้งที่กดพิมพ์ (archiveKpiPrintPdf ใน overlay-pdf route)
  const printArchives = await prisma.kpiPrintArchive.findMany({
    where: { metricId: metric.id, periodYear: year },
    orderBy: { printedAt: "desc" },
    take: 20,
  });
  const printerNames = await getNameMap(printArchives.map((a) => a.printedByEmail));
  const archiveUrls = await getSignedUrls(printArchives.map((a) => a.filePath));
  const source = findAutoSource(metric.autoSourceKey);

  // รูปแบบกราฟ (K3): ratio ที่มีตัวเศษ/ตัวหารจริง → แท่งคู่ + เส้น % · จำนวนนับ (G3, Y1) → แท่งอย่างเดียว · นอกนั้นเส้นเดิม
  const trendKind =
    metric.valueMode === "ratio" && metric.numeratorKey && metric.denominatorKey ? "ratio"
    : metric.unit === "count" ? "bars"
    : "line";

  // ตัดสินยอดรวมทั้งปี — เฉพาะ KPI ที่เป้าจริงเป็นรายปี (targetScope: "year") งวดรายเดือนของ metric
  // แบบนี้ไม่ถูกตัดสินผ่าน/ไม่ผ่านเลย (status = "annual_target" จาก computePeriod()) มีแค่ยอดรวมทั้งปี
  // ที่ตัดสินจริงตรงนี้ ส่งเป็น prop ให้ KpiEntryTable ไปแสดง badge ที่แถว "รวม/เฉลี่ย" ท้ายตาราง
  const yearStatus =
    metric.targetScope === "year"
      ? judgeYearSummary({ targetValue: metric.targetValue, direction: metric.direction }, summary.value)
      : null;

  const rows: PeriodRow[] = periods.map((p) => ({
    month: p.period.month,
    inputs: p.inputs,
    value: p.value,
    status: p.status,
    reason: p.reason,
    autoKeys: p.autoKeys,
    extras: p.extras,
    recordCount: p.recordCount ?? 0,
    effective: p.effective,
    locked: p.locked,
    lockedAt: p.lockedAt,
    unlockedReason: p.unlockedReason,
    unlockedBy: p.unlockedBy,
    note: p.note
      ? {
          verifierName: p.note.verifierName,
          reasonNotMet: p.note.reasonNotMet,
          rootCause: p.note.rootCause,
          correctiveAction: p.note.correctiveAction,
          owner: p.note.owner,
          dueDate: p.note.dueDate,
          remark: p.note.remark,
          fixStatus: p.note.fixStatus,
        }
      : null,
  }));

  return (
    <PageShell title={metric.name} subtitle={`ใบบันทึก KPI ปี ${year + 543} · ${CADENCE_LABEL[metric.cadence]}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <NxKpiSheet
            metric={{
              id: metric.id,
              key: metric.key,
              code: kpiCode(metric.key),
              name: metric.name,
              cadence: metric.cadence,
              unit: metric.unit,
              indicator: metric.indicator,
              targetText: metric.targetText,
              targetValue: metric.targetValue,
              direction: metric.direction,
              inputs: metric.inputs,
              chartKind: trendKind,
              numeratorKey: metric.numeratorKey,
              denominatorKey: metric.denominatorKey,
              sourceDescription: source?.description ?? null,
              // เกณฑ์วันทำการมีเฉพาะ onboarding_ontime (M2 ใช้ SLA จาก /settings/service-desk, M3 ใช้ targetValue ตรง ๆ)
              onboardingWindowDays: source?.key === "onboarding_ontime" ? metric.onboardingWindowDays ?? null : undefined,
            }}
            year={year}
            rows={rows}
            summary={summary}
            yearStatus={yearStatus}
            canWrite={canWrite}
            canAdmin={canAdmin}
            aiEnabled={aiEnabled}
            recordColumns={source?.recordColumns ? [...source.recordColumns] : undefined}
            pdfHref={pdfTemplate ? `/api/kpi/${metric.key}/overlay-pdf?year=${year}` : undefined}
            facts={[
              { label: "วัตถุประสงค์", value: metric.objective },
              { label: "ดัชนีชี้วัด (KPI)", value: metric.indicator },
              { label: "ค่าเป้าหมาย KPI", value: metric.targetText },
              { label: "วิธีคำนวณ", value: metric.formula },
              { label: "การรายงาน", value: CADENCE_LABEL[metric.cadence] },
              { label: "ผู้ตรวจสอบ/รับรอง", value: metric.verifierName },
              { label: "ช่วงที่บังคับใช้", value: effectiveText(metric) },
              { label: "ผู้อนุมัติ", value: [metric.approverName, metric.approverTitle].filter(Boolean).join(" · ") || null },
            ]}
            prints={printArchives.map((a) => ({
              id: a.id,
              when: formatDateTime(a.printedAt),
              by: a.printedByEmail ? printerNames[a.printedByEmail] ?? a.printedByEmail : null,
              url: archiveUrls[a.filePath] ?? null,
            }))}
          />
        </div>
      </div>
    </PageShell>
  );
}

function effectiveText(m: {
  effectiveFromYear: number | null;
  effectiveFromMonth: number | null;
  effectiveToYear: number | null;
  effectiveToMonth: number | null;
}): string {
  // "ก.ย. 2569" ไม่ใช่ "9/2569" — เลขเดือน/ปีพ.ศ. อ่านเหมือนเศษส่วน
  const fmt = (year: number, month: number) => `${periodLabel({ year, month }, "monthly", { short: true })} ${year + 543}`;
  const from = m.effectiveFromYear ? fmt(m.effectiveFromYear, m.effectiveFromMonth ?? 1) : null;
  const to = m.effectiveToYear ? fmt(m.effectiveToYear, m.effectiveToMonth ?? 12) : null;
  if (!from && !to) return "ทุกงวด";
  if (from && to) return `${from} – ${to}`;
  return from ? `ตั้งแต่ ${from}` : `ถึง ${to}`;
}
