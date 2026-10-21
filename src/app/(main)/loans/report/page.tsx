export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL, trailingMonthsRangeTh, trailingMonthKeysTh, monthKeyTh } from "@/lib/report-range";
import { loanReportWhere } from "@/lib/utils/loan-report-range";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { LoanReportNxView, type LoanRank, type LoanReportRow } from "@/components/loans/loan-report-nx-view";
import { formatDate, formatDateTime, thTodayDate } from "@/lib/utils";
import { pendingShareInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { previousRange, compareDelta } from "@/lib/report-compare";
import { viewGate } from "@/components/layout/require-view";

const STATUS_TH: Record<string, string> = {
  requested: "รออนุมัติ", approved: "รอมารับ", picked_up: "กำลังยืม", returned: "คืนแล้ว", cancelled: "ยกเลิก",
};

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

export default async function LoanReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const denied = await viewGate("asset:view");
  if (denied) return denied;
  const sp = await searchParams;
  const range = resolveRange(sp);
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน

  const trendWindow = trailingMonthsRangeTh(12);
  const [operator, loans, trendLoans, prevLoans] = await Promise.all([
    getOperator(),
    prisma.assetLoan.findMany({
      where: loanReportWhere(range.from, range.to),
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true } },
        department: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.assetLoan.findMany({
      where: loanReportWhere(trendWindow.from, trendWindow.to),
      select: { createdAt: true, status: true },
    }),
    // งวดก่อน: เงื่อนไขเดียวกัน ต่างแค่ช่วงวัน — นับเฉพาะเหตุการณ์ (ยืม/คืน/ยกเลิก) ไม่เทียบสถานะ ณ วันนี้
    prisma.assetLoan.findMany({ where: loanReportWhere(prev.from, prev.to), select: { status: true } }),
  ]);
  const pc = (cur: number, prevN: number, higherIsGood: boolean | null) =>
    compareDelta(cur, prevLoans.length ? prevN : null, { word: prev.word, higherIsGood });

  // เกินกำหนดคืน = ยังถือเครื่องอยู่ (picked_up) และเลยวันคืนแล้ว — เทียบเที่ยงคืนวันนี้ (endDate เป็น @db.Date)
  // เกณฑ์เดียวกับ overdueLoan ใน src/lib/alerts.ts
  const todayStart = thTodayDate();
  const isOverdue = (l: (typeof loans)[number]) => l.status === "picked_up" && l.endDate < todayStart;

  const returned = loans.filter((l) => l.status === "returned").length;
  const pickedUp = loans.filter((l) => l.status === "picked_up").length;
  const overdue = loans.filter(isOverdue).length;
  const cancelled = loans.filter((l) => l.status === "cancelled").length;

  const borrowerName = (l: (typeof loans)[number]) => [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" ") || "-";
  const deviceLabel = (l: (typeof loans)[number]) => l.asset.deviceName ?? l.asset.brand ?? "";

  function rank<T>(rows: T[], keyOf: (r: T) => string): LoanRank[] {
    const m = new Map<string, number>();
    for (const r of rows) { const k = keyOf(r); m.set(k, (m.get(k) ?? 0) + 1); }
    return Array.from(m.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  }

  const byBorrower = rank(loans, borrowerName);
  const byDepartment = rank(loans, (l) => l.department?.name ?? "ไม่ระบุแผนก");
  const byAsset = rank(loans, (l) => `${l.asset.assetId} · ${deviceLabel(l)}`.trim());
  const overdueByBorrower = rank(loans.filter(isOverdue), borrowerName);

  // การยืมรายเดือน 12 เดือนล่าสุด — bucket ตาม createdAt (วันที่ทำรายการ) เหมือน loanReportWhere ไม่ผูกกับช่วงที่เลือก
  const trendMonths = trailingMonthKeysTh(12);
  const monthIndex = new Map(trendMonths.map((m, i) => [m.key, i]));
  // "กำลังยืม"/"เกินกำหนดคืน" ไม่มีเส้นแนวโน้ม เพราะเป็นสถานะ ณ ปัจจุบัน ไม่ใช่เหตุการณ์รายเดือน
  const totalSeries = trendMonths.map(() => 0), returnedSeries = trendMonths.map(() => 0), cancelledSeries = trendMonths.map(() => 0);
  for (const l of trendLoans) {
    const idx = monthIndex.get(monthKeyTh(l.createdAt).key);
    if (idx === undefined) continue;
    totalSeries[idx]++;
    if (l.status === "returned") returnedSeries[idx]++;
    if (l.status === "cancelled") cancelledSeries[idx]++;
  }

  const summary = [
    { label: "การยืมทั้งหมด", value: `${loans.length}`, ...pc(loans.length, prevLoans.length, null) },
    { label: "คืนแล้ว", value: `${returned}`, ...pc(returned, prevLoans.filter((l) => l.status === "returned").length, true) },
    { label: "กำลังยืม", value: `${pickedUp}` },
    { label: "เกินกำหนดคืน", value: `${overdue}` },
    { label: "ยกเลิก", value: `${cancelled}`, ...pc(cancelled, prevLoans.filter((l) => l.status === "cancelled").length, false) },
  ];
  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";
  const generatedAt = formatDateTime(new Date());

  const pdfSpec = {
    title: "รายงานการยืม-คืนอุปกรณ์",
    org: ORG,
    docSlug: "loans",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt,
    filterSummary: `ช่วงเวลา: ${periodLabel} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    logo: true,
    kpis: summary,
    callouts: pendingShareInsight(overdue, pickedUp, { subject: "การยืมที่ถืออยู่และเกินกำหนดคืน" }),
    // undefined เมื่อไม่มีข้อมูล — กัน PDF ขึ้นหัวข้อกราฟเปล่า (ยึดแบบเดียวกับ stock/report)
    charts: loans.length
      ? [
          { type: "ranked" as const, heading: "ผู้ยืมบ่อยที่สุด", items: byBorrower.slice(0, 10) },
          { type: "ranked" as const, heading: "แผนกที่ยืมบ่อยที่สุด", items: byDepartment.slice(0, 10) },
          { type: "ranked" as const, heading: "อุปกรณ์ที่ถูกยืมบ่อยที่สุด", items: byAsset.slice(0, 10) },
        ]
      : undefined,
    appendix: true,
    table: {
      heading: `รายการยืม (${loans.length})`,
      columns: ["เลขที่", "อุปกรณ์", "ผู้ยืม", "แผนก", "ยืม", "กำหนดคืน", "สถานะ"],
      colFlex: [1.1, 1.7, 1.4, 1.2, 1, 1, 1],
      rows: loans.map((l) => [
        l.loanNo,
        `${l.asset.assetId} ${deviceLabel(l)}`.trim(),
        borrowerName(l),
        l.department?.name ?? "-",
        formatDate(l.startDate),
        formatDate(l.endDate),
        `${STATUS_TH[l.status] ?? l.status}${isOverdue(l) ? " (เกินกำหนด)" : ""}`,
      ]),
    },
  };

  const rows: LoanReportRow[] = loans.map((l) => ({
    id: l.id, loanNo: l.loanNo, status: l.status, overdue: isOverdue(l),
    assetId: l.asset.assetId, deviceLabel: deviceLabel(l) || l.asset.assetId,
    borrowerFullName: borrowerName(l), departmentName: l.department?.name ?? null,
    start: dateOnly(l.startDate), end: dateOnly(l.endDate),
  }));

  return (
    <PageShell subnav={<LoanSubnav />} title="รายงานการยืม-คืน" subtitle={`${periodLabel} · ${range.label}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LoanReportNxView
            toolbar={<NxReportToolbar basePath="/loans/report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="loan-report" />}
            periodLabel={periodLabel} rangeLabel={range.label} generatedAt={generatedAt}
            rows={rows}
            months={trendMonths.map((m, i) => ({ key: m.key, label: m.label, count: totalSeries[i], returned: returnedSeries[i], cancelled: cancelledSeries[i] }))}
            ranks={{ borrower: byBorrower, department: byDepartment, asset: byAsset, overdue: overdueByBorrower }}
          />
        </div>
      </div>
    </PageShell>
  );
}
