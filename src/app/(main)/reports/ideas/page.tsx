import { ReportPage } from "@/components/reports/nx-report-page";
import { IdeaReportActions, NxIdeaReport } from "@/components/reports/nx-idea-report";
import { viewGate } from "@/components/layout/require-view";
import { requireAuth } from "@/lib/actions/_session";
import { listIdeaFiscalYears, loadIdeaReportRows } from "@/lib/idea/report-data";
import { fiscalYearSpan, monthsStarted } from "@/lib/idea/report.pure";
import { TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * รายงานไอเดียปรับปรุงพัฒนาระบบรายปีงบ — แบบ A "ท่อไอเดีย" (docs/mockups/ideas-report-nx-minimal.html)
 * นับตามวันที่ส่งเรื่อง สถานะ ณ ตอนนี้ (CONTEXT.md "Idea fiscal year") · แสดงแค่แผนก ไม่มีชื่อผู้เสนอ
 * ปุ่ม "นำเสนอ" → /reports/ideas/present (ปีงบเดียวกัน)
 */
export default async function IdeaReportPage({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  const denied = await viewGate("idea:view");
  if (denied) return denied;
  const operator = await requireAuth();
  const now = new Date();
  const years = await listIdeaFiscalYears(now);
  const asked = Number((await searchParams).fy);
  const fy = years.includes(asked) ? asked : years[0];
  const rows = await loadIdeaReportRows(fy, now);
  const generatedAt = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "medium", timeStyle: "short" }).format(now);

  return (
    <ReportPage
      title="รายงานไอเดียปรับปรุงพัฒนาระบบ"
      subtitle={`ปีงบประมาณ ${fy}`}
      sub={`ปีงบประมาณ ${fy} (${fiscalYearSpan(fy)}) · นับตามวันที่ส่งเรื่อง · สถานะ ณ วันนี้`}
      actions={<IdeaReportActions fy={fy} years={years} rows={rows} generatedAt={generatedAt} preparedBy={operator.name ?? null} />}
    >
      <NxIdeaReport fy={fy} rows={rows} started={monthsStarted(fy, todayISOInThailand(now))} />
    </ReportPage>
  );
}
