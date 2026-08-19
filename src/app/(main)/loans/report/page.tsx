export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { loanReportWhere } from "@/lib/utils/loan-report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { BackLink } from "@/components/ui/back-link";
import { formatDate, formatDateTime } from "@/lib/utils";
import { pendingShareInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

const STATUS_TH: Record<string, string> = {
  requested: "รออนุมัติ", approved: "รอมารับ", picked_up: "กำลังยืม", returned: "คืนแล้ว", cancelled: "ยกเลิก",
};

const STATUS_BADGE: Record<string, string> = {
  requested: "bg-violet/15 text-violet",
  approved: "bg-violet/15 text-violet",
  picked_up: "bg-warm/15 text-warm",
  returned: "bg-primary/15 text-primary",
  cancelled: "bg-muted text-muted-foreground",
};

export default async function LoanReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  const operator = await getOperator();
  const loans = await prisma.assetLoan.findMany({
    where: loanReportWhere(range.from, range.to),
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true } },
      department: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  // เกินกำหนดคืน = ยังถือเครื่องอยู่ (picked_up) และเลยวันคืนแล้ว — เทียบเที่ยงคืนวันนี้ (endDate เป็น @db.Date)
  // เกณฑ์เดียวกับ overdueLoan ใน src/lib/alerts.ts
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const isOverdue = (l: (typeof loans)[number]) => l.status === "picked_up" && l.endDate < todayStart;

  const returned = loans.filter((l) => l.status === "returned").length;
  const pickedUp = loans.filter((l) => l.status === "picked_up").length;
  const overdue = loans.filter(isOverdue).length;
  const cancelled = loans.filter((l) => l.status === "cancelled").length;

  const borrowerName = (l: (typeof loans)[number]) => [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" ") || "-";

  function rank<T>(rows: T[], keyOf: (r: T) => string) {
    const m = new Map<string, number>();
    for (const r of rows) { const k = keyOf(r); m.set(k, (m.get(k) ?? 0) + 1); }
    return Array.from(m.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  }

  const byBorrower = rank(loans, borrowerName);
  const byDepartment = rank(loans, (l) => l.department?.name ?? "ไม่ระบุแผนก");
  const byAsset = rank(loans, (l) => `${l.asset.assetId} · ${l.asset.deviceName ?? l.asset.brand ?? ""}`.trim());
  const overdueByBorrower = rank(loans.filter(isOverdue), borrowerName);

  const summary: { label: string; value: string; accent: string }[] = [
    { label: "การยืมทั้งหมด", value: `${loans.length}`, accent: "hsl(var(--violet))" },
    { label: "คืนแล้ว", value: `${returned}`, accent: "hsl(var(--primary))" },
    { label: "กำลังยืม", value: `${pickedUp}`, accent: "hsl(var(--warm))" },
    { label: "เกินกำหนดคืน", value: `${overdue}`, accent: "hsl(var(--destructive))" },
    { label: "ยกเลิก", value: `${cancelled}`, accent: "hsl(var(--muted-foreground))" },
  ];

  const pdfSpec = {
    title: "รายงานการยืม-คืนอุปกรณ์",
    org: ORG,
    docSlug: "loans",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: summary.map((s) => ({ label: s.label, value: s.value })),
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
        `${l.asset.assetId} ${l.asset.deviceName ?? l.asset.brand ?? ""}`.trim(),
        borrowerName(l),
        l.department?.name ?? "-",
        formatDate(l.startDate),
        formatDate(l.endDate),
        `${STATUS_TH[l.status] ?? l.status}${isOverdue(l) ? " (เกินกำหนด)" : ""}`,
      ]),
    },
  };

  const rankTables: { heading: string; col: string; rows: { name: string; count: number }[] }[] = [
    { heading: "ผู้ยืมบ่อยที่สุด", col: "ผู้ยืม", rows: byBorrower },
    { heading: "แผนกที่ยืมบ่อยที่สุด", col: "แผนก", rows: byDepartment },
    { heading: "อุปกรณ์ที่ถูกยืมบ่อยที่สุด", col: "อุปกรณ์", rows: byAsset },
    { heading: "ผู้ที่ค้างคืนเกินกำหนด", col: "ผู้ยืม", rows: overdueByBorrower },
  ];

  return (
    <div className="flex flex-col p-6">
      <BackLink href="/loans" label="กลับหน้ายืม-คืน" className="no-print mb-3" />
      <ReportToolbar basePath="/loans/report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="loan-report" />

      <div className="print-root mt-4 overflow-hidden rounded-xl border border-border bg-card text-foreground print:border-0">
        {/* Header band */}
        <div className="relative overflow-hidden border-b-4 border-primary/60 bg-gradient-to-r from-primary/10 via-card to-card px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary print:border print:border-primary/30">
                <span className="text-xl">📤</span>
              </div>
              <div>
                <h1 className="font-manrope text-xl font-bold tracking-tight">รายงานการยืม-คืนอุปกรณ์</h1>
                <p className="text-xs text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p className="inline-block rounded-md bg-foreground/[0.06] px-2 py-0.5 text-xs font-medium text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</p>
              <p className="mt-1">{range.label}</p>
              <p className="mt-0.5">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
            </div>
          </div>
        </div>

        <div className="p-6">
          <div className="mb-1.5 flex items-baseline gap-2">
            <h2 className="text-sm font-semibold">สรุป</h2>
            <span className="text-2xs text-muted-foreground">
              * นับตามวันที่ทำรายการยืมในช่วงที่เลือก · &quot;เกินกำหนดคืน&quot; คือสถานะ ณ ปัจจุบัน ·
              ดูวันส่งมอบ/รับคืนจริงและสภาพตอนคืนได้ที่{" "}
              <Link href="/loans/history" className="text-primary hover:underline">ประวัติการยืม-คืน</Link>
            </span>
          </div>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {summary.map((s) => (
              <div key={s.label} className="relative overflow-hidden rounded-xl border border-border bg-foreground/[0.02] p-3.5 pl-4">
                <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: s.accent }} />
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="mt-0.5 font-manrope text-xl font-bold tabular-nums" style={{ color: s.accent }}>{s.value}</p>
              </div>
            ))}
          </div>

          <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {rankTables.map((t) => (
              <div key={t.heading}>
                <h2 className="mb-2 text-sm font-semibold">{t.heading}</h2>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[280px] text-xs">
                    <thead>
                      <tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground">
                        <th className="px-3 py-2">{t.col}</th>
                        <th className="px-3 py-2 text-right">จำนวนครั้ง</th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.rows.slice(0, 10).map((r, idx) => (
                        <tr key={r.name} className={idx % 2 ? "bg-foreground/[0.015]" : ""}>
                          <td className="px-3 py-2">{r.name}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{r.count}</td>
                        </tr>
                      ))}
                      {t.rows.length === 0 && <tr><td colSpan={2} className="py-4 text-center text-muted-foreground">ไม่มีข้อมูล</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>

          <h2 className="mb-2 text-sm font-semibold">รายการยืม ({loans.length})</h2>
          {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); print ใช้ตารางเสมอ (@media print บังคับ display) */}
          <div className="hidden overflow-x-auto rounded-xl border border-border sm:block print:block">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2 whitespace-nowrap">เลขที่</th>
                  <th className="px-3 py-2">อุปกรณ์</th>
                  <th className="px-3 py-2">ผู้ยืม</th>
                  <th className="px-3 py-2">แผนก</th>
                  <th className="px-3 py-2 whitespace-nowrap">ยืม</th>
                  <th className="px-3 py-2 whitespace-nowrap">กำหนดคืน</th>
                  <th className="px-3 py-2">สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {loans.map((l, idx) => (
                  <tr key={l.id} className={`align-top ${idx % 2 ? "bg-foreground/[0.015]" : ""}`}>
                    <td className="px-3 py-2 whitespace-nowrap font-mono">
                      <Link href={`/loans/${l.loanNo}`} className="text-primary hover:underline">{l.loanNo}</Link>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-mono text-primary">{l.asset.assetId}</span>
                      <span className="ml-1.5 text-muted-foreground">{l.asset.deviceName ?? l.asset.brand ?? ""}</span>
                    </td>
                    <td className="px-3 py-2 font-medium">{borrowerName(l)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{l.department?.name ?? "-"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(l.startDate)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(l.endDate)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold ${STATUS_BADGE[l.status] ?? "bg-muted text-muted-foreground"}`}>
                        {STATUS_TH[l.status] ?? l.status}
                      </span>
                      {isOverdue(l) && <span className="ml-1.5 inline-flex items-center rounded-full bg-destructive/15 px-2 py-0.5 text-2xs font-semibold text-destructive">เกินกำหนด</span>}
                    </td>
                  </tr>
                ))}
                {loans.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">ไม่มีการยืมในช่วงนี้</td></tr>}
              </tbody>
            </table>
          </div>

          {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง ไม่พิมพ์ (มีตารางให้พิมพ์แล้วด้านบน) */}
          <div className="no-print space-y-2 sm:hidden">
            {loans.length === 0 ? (
              <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่มีการยืมในช่วงนี้</p>
            ) : (
              loans.map((l) => (
                <div key={l.id} className="space-y-1.5 rounded-xl border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/loans/${l.loanNo}`} className="font-mono text-xs text-primary hover:underline">{l.loanNo}</Link>
                    <div className="flex flex-wrap justify-end gap-1">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold ${STATUS_BADGE[l.status] ?? "bg-muted text-muted-foreground"}`}>
                        {STATUS_TH[l.status] ?? l.status}
                      </span>
                      {isOverdue(l) && <span className="inline-flex items-center rounded-full bg-destructive/15 px-2 py-0.5 text-2xs font-semibold text-destructive">เกินกำหนด</span>}
                    </div>
                  </div>
                  <p className="text-xs">
                    <span className="font-mono text-primary">{l.asset.assetId}</span>
                    <span className="ml-1.5 text-muted-foreground">{l.asset.deviceName ?? l.asset.brand ?? ""}</span>
                  </p>
                  <p className="text-xs font-medium text-foreground">{borrowerName(l)}</p>
                  <p className="text-2xs text-muted-foreground">{l.department?.name ?? "-"}</p>
                  <p className="text-2xs text-muted-foreground">ยืม {formatDate(l.startDate)} · กำหนดคืน {formatDate(l.endDate)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
