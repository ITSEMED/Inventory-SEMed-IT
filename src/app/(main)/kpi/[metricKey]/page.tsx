import { notFound } from "next/navigation";
import Link from "next/link";
import { Printer, FileDown } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { SectionCard } from "@/components/ui/section-card";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { getSignedUrls } from "@/lib/media";
import { formatDateTime } from "@/lib/utils";
import { loadKpiYear, listKpiYears } from "@/lib/kpi/load";
import { findAutoSource, periodLabel } from "@/lib/kpi/definitions";
import { judgeYearSummary } from "@/lib/kpi/compute";
import { KpiEntryTable, type PeriodRow } from "./kpi-entry-table";
import { KpiExportButtons } from "./export-buttons";
import { OnboardingWindowEditor } from "./onboarding-window-editor";
import { KpiTrendChart } from "@/components/kpi/lazy-charts";
import type { TrendPoint } from "@/components/kpi/kpi-trend-chart";
import { isGeminiConfigured } from "@/lib/gemini";
import { getNameMap } from "@/lib/user-names.server";

export const dynamic = "force-dynamic";

const CADENCE_LABEL = { monthly: "ทุกเดือน", quarterly: "ทุกไตรมาส", yearly: "ทุกสิ้นปี" } as const;

export default async function KpiMetricPage({
  params,
  searchParams,
}: {
  params: Promise<{ metricKey: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  await requireAuth();
  const { metricKey } = await params;
  const sp = await searchParams;
  const years = await listKpiYears();
  const year = Number(sp.year) || years[0];

  const aiEnabled = isGeminiConfigured();
  const [data, canWrite, canAdmin, pdfTemplate] = await Promise.all([
    loadKpiYear(year, { metricKey }),
    hasCap("kpi:write"),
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

  // กราฟแนวโน้ม — เฉพาะงวดที่บังคับใช้จริง ตัดงวดอนาคต/ไม่บังคับใช้ทิ้งไปตั้งแต่ต้น (ไม่ใช่แค่ซ่อนด้วย CSS)
  const trendPoints: TrendPoint[] = periods
    .filter((p) => p.effective)
    .map((p) => ({
      month: p.period.month,
      label: periodLabel(p.period, metric.cadence, { short: true }),
      value: p.value,
      status: p.status,
      effective: p.effective,
    }));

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink href={`/kpi?year=${year}`} label="กลับหน้าตัวชี้วัด" className="w-fit" />
        <div className="flex flex-wrap items-center gap-2">
          {pdfTemplate && (
            <a
              href={`/api/kpi/${metric.key}/overlay-pdf?year=${year}`}
              target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-foreground/[0.04]"
            >
              <Printer className="h-3.5 w-3.5" /> พิมพ์ PDF (ทับแม่แบบ)
            </a>
          )}
          <KpiExportButtons metricKey={metric.key} year={year} />
        </div>
      </div>

      {/* หัวใบตามฟอร์ม ISO — เรียงลำดับช่องเหมือนกระดาษเพื่อให้เทียบกับใบจริงได้ทันที */}
      <SectionCard title="หัวใบ (ตามแบบฟอร์ม FM-MR-16-1)">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm md:grid-cols-2">
          <Fact label="วัตถุประสงค์" value={metric.objective} />
          <Fact label="ดัชนีชี้วัด (KPI)" value={metric.indicator} />
          <Fact label="ค่าเป้าหมาย KPI" value={metric.targetText} />
          <Fact label="วิธีคำนวณ" value={metric.formula} />
          <Fact label="การรายงาน" value={CADENCE_LABEL[metric.cadence]} />
          <Fact label="ผู้ตรวจสอบ/รับรอง" value={metric.verifierName} />
          <Fact
            label="ช่วงที่บังคับใช้"
            value={effectiveText(metric)}
          />
          <Fact label="ผู้อนุมัติ" value={[metric.approverName, metric.approverTitle].filter(Boolean).join(" · ") || null} />
        </dl>
        {source && (
          <div className="mt-3 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p><span className="font-semibold text-foreground">🤖 ระบบคำนวณให้อัตโนมัติ</span> — {source.description}</p>
            {/* เกณฑ์วันทำการของ M1 hardcode ไว้ในโค้ดมาก่อน ผู้ใช้ขอให้แก้เองได้ (2569-09-02) —
                เฉพาะ onboarding_ontime เท่านั้นที่มีเกณฑ์นี้ (M2 ใช้ SLA จาก /settings/ticket-system,
                M3 ใช้ targetValue ของ KPI ข้อนั้นตรงๆ อยู่แล้ว ไม่ต้องมีตัวแก้แยก) */}
            {source.key === "onboarding_ontime" && (
              canAdmin
                ? <OnboardingWindowEditor metricId={metric.id} currentDays={metric.onboardingWindowDays} />
                : <p className="mt-2 text-2xs">เกณฑ์ทันเวลาปัจจุบัน: {metric.onboardingWindowDays ?? 1} วันทำการ (แก้ได้เฉพาะแอดมิน)</p>
            )}
          </div>
        )}
      </SectionCard>

      {/* กราฟแนวโน้ม — ข้ามถ้ามีข้อมูลไม่พอ (KPI รายปีมีแค่งวดเดียว วาดเส้นแนวโน้มไม่มีความหมาย) */}
      {metric.cadence !== "yearly" && trendPoints.filter((p) => p.value != null).length > 1 && (
        <SectionCard title="แนวโน้ม">
          <KpiTrendChart points={trendPoints} unit={metric.unit} targetValue={metric.targetValue} />
        </SectionCard>
      )}

      <SectionCard
        title={`ผลรายงวด ปี ${year + 543}`}
        actions={
          <Link href={`/kpi?year=${year}`} className="text-xs text-primary underline-offset-4 hover:underline">
            ดูภาพรวมทุกตัวชี้วัด →
          </Link>
        }
      >
        {!canWrite && (
          <p className="mb-2 text-xs text-muted-foreground">
            บัญชีของคุณไม่มีสิทธิ์กรอกผล KPI (ต้องมีสิทธิ์ <code>kpi:write</code>) — ดูได้อย่างเดียว
          </p>
        )}
        <KpiEntryTable
          metricId={metric.id}
          metricKey={metric.key}
          metricName={metric.name}
          metricInfo={{
            indicator: metric.indicator,
            targetText: metric.targetText,
            targetValue: metric.targetValue,
            direction: metric.direction,
          }}
          year={year}
          cadence={metric.cadence}
          unit={metric.unit}
          inputs={metric.inputs}
          rows={rows}
          summary={summary}
          yearStatus={yearStatus}
          canWrite={canWrite}
          canAdmin={canAdmin}
          aiEnabled={aiEnabled}
          recordColumns={source?.recordColumns ? [...source.recordColumns] : undefined}
        />
        {/* ข้อความอธิบายเมื่อ KPI ข้อนี้ไม่มีปุ่ม "ดูรายการ" เลย — 2 กรณีที่หน้าตาต่างกันโดยตั้งใจ
            (ห้ามเงียบทั้งคู่): ไม่มี source เลย = กรอกมือ · มี source แต่ไม่มี recordColumns = เลิกใช้แล้ว
            (M1 onboarding_ontime — ทุกงวดเป็น not_effective ตลอดไป ไม่มีประโยชน์จะมี drill-down) */}
        {!source && (
          <p className="mt-2 text-xs text-muted-foreground">ตัวเลขนี้กรอกมือ ไม่มีรายการอ้างอิงในระบบ</p>
        )}
        {source && !source.recordColumns && (
          <p className="mt-2 text-xs text-muted-foreground">ตัวชี้วัดนี้ไม่ได้บังคับใช้แล้ว จึงไม่มีรายการให้ดู</p>
        )}
      </SectionCard>

      {printArchives.length > 0 && (
        <SectionCard title="ประวัติการพิมพ์ PDF">
          <ul className="divide-y divide-border text-xs">
            {printArchives.map((a) => {
              const url = archiveUrls[a.filePath];
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="text-muted-foreground">
                    {formatDateTime(a.printedAt)} {a.printedByEmail ? `· ${printerNames[a.printedByEmail] ?? a.printedByEmail}` : ""}
                  </span>
                  {url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                      <FileDown className="h-3.5 w-3.5" /> เปิดไฟล์
                    </a>
                  ) : (
                    <span className="text-muted-foreground/50">ไฟล์ไม่พร้อมใช้งาน</span>
                  )}
                </li>
              );
            })}
          </ul>
        </SectionCard>
      )}
    </PageShell>
  );
}

function Fact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{value?.trim() ? value : "—"}</dd>
    </div>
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
