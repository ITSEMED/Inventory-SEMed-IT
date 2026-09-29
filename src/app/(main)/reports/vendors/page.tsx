import { pdfCellText } from "@/lib/export/pdf-cell";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { VendorScorecardTable, type VendorScorecardDisplayRow } from "@/components/reports/vendor-scorecard-table";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { buildVendorScorecard, type VendorTicketInput } from "@/lib/utils/vendor-scorecard";
import { Store, Wrench, Repeat, Clock } from "lucide-react";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Wrench; label: string; value: string; sub?: string }) {
  return (
    <Card className="surface-interactive p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">{value}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

export default async function VendorScorecardPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });

  // operator ไม่ผูกกับ tickets เลย (แค่ preparedBy ตอน export PDF) — เดิมรอ tickets+allAssetTickets
  // (2 round-trip ต่อกัน) ก่อนค่อยไปรอ operator อีกที ยิงคู่ขนานกับ tickets (ก้อนแรกสุด) แทน
  const [tickets, operator] = await Promise.all([
    // ดึงใบซ่อมทุกใบที่ไม่ยกเลิกในช่วงเวลาที่เลือก (ใช้จัดกลุ่มตามร้าน)
    prisma.repairTicket.findMany({
      where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: range.from, lte: range.to } },
      include: { vendor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    getOperator(),
  ]);

  // ใบซ่อม "ทุกร้าน ทุกช่วงเวลา" ของเครื่องที่ปรากฏในช่วงที่เลือก — ใช้หา follow-up ข้ามช่วงเวลาได้ถูกต้อง
  // (ไม่จำกัดแค่ในช่วง range เพราะซ่อมซ้ำอาจเกิดหลัง range สิ้นสุดพอดี)
  const assetIds = Array.from(new Set(tickets.map((t) => t.assetId)));
  const allAssetTickets = assetIds.length
    ? await prisma.repairTicket.findMany({
        where: { assetId: { in: assetIds }, deletedAt: null },
        select: { assetId: true, createdAt: true, status: true },
      })
    : [];

  const toolbar = <ReportToolbar basePath="/reports/vendors" period={range.period} from={sp.from} to={sp.to} />;

  if (tickets.length === 0) {
    return (
      <div className="flex flex-col">
        <TopBar title="คะแนนร้านซ่อม (Vendor Scorecard)" subtitle="เปรียบเทียบความน่าเชื่อถือของร้าน/ศูนย์ซ่อมแต่ละแห่ง" />
        <div className="flex-1 space-y-6 p-6">
          <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="no-print w-fit" />
          {toolbar}
          <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
              <Store className="h-6 w-6 text-primary" />
            </div>
            <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีข้อมูลใบซ่อมในช่วงที่เลือก</p>
            <p className="max-w-md text-xs text-muted-foreground">ระบบจะเปรียบเทียบร้านซ่อมเมื่อมีประวัติใบซ่อมสะสม</p>
          </Card>
        </div>
      </div>
    );
  }

  const vendorTickets: VendorTicketInput[] = tickets.map((t) => ({
    vendorKey: t.vendorId != null ? `v${t.vendorId}` : (t.vendorName?.trim() || "ไม่ระบุร้าน"),
    vendorLabel: t.vendor?.name ?? t.vendorName?.trim() ?? "ไม่ระบุร้าน",
    assetId: t.assetId,
    status: t.status,
    cost: t.cost != null ? Number(t.cost) : null,
    sentDate: t.sentDate,
    returnedDate: t.returnedDate,
  }));

  const scorecard = buildVendorScorecard(vendorTickets, allAssetTickets, 30);
  const displayRows: VendorScorecardDisplayRow[] = scorecard
    .map((r) => ({ ...r }))
    .sort((a, b) => b.ticketCount - a.ticketCount);

  const totalCost = displayRows.reduce((s, r) => s + r.totalCost, 0);
  const turnaroundRows = displayRows.filter((r) => r.avgTurnaroundDays != null);
  const avgTurnaroundAll = turnaroundRows.length
    ? turnaroundRows.reduce((s, r) => s + (r.avgTurnaroundDays ?? 0), 0) / turnaroundRows.length
    : null;
  const worstRecurrence = [...displayRows]
    .filter((r) => r.recurrenceRatePercent != null)
    .sort((a, b) => (b.recurrenceRatePercent ?? 0) - (a.recurrenceRatePercent ?? 0))[0];

  const excelRows = displayRows.map((r) => ({
    "ร้าน/ศูนย์ซ่อม": r.vendorLabel,
    "จำนวนใบซ่อม": r.ticketCount,
    "ค่าซ่อมรวม": r.totalCost,
    "เวลาซ่อมเฉลี่ย (วัน)": r.avgTurnaroundDays != null ? Math.round(r.avgTurnaroundDays * 10) / 10 : "-",
    "% ซ่อมซ้ำภายใน 30 วัน": r.recurrenceRatePercent != null ? Math.round(r.recurrenceRatePercent * 10) / 10 : "-",
  }));

  const pdfCols = excelRows.length ? Object.keys(excelRows[0]) : [];
  // ร้าน/ศูนย์ซ่อม / จำนวนใบซ่อม / ค่าซ่อมรวม / เวลาซ่อมเฉลี่ย / % ซ่อมซ้ำ
  const pdfColFlex = [2.2, 1, 1.2, 1.4, 1.4];
  const pdfSpec = {
    title: "รายงานคะแนนร้านซ่อม (Vendor Scorecard)",
    org: ORG,
    docSlug: "vendors",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    kpis: [
      { label: "ร้าน/ศูนย์ซ่อมทั้งหมด", value: `${displayRows.length}` },
      { label: "ใบซ่อมทั้งหมด", value: `${tickets.length}` },
      { label: "ค่าซ่อมรวม", value: formatCurrency(totalCost) },
      { label: "เวลาซ่อมเฉลี่ย", value: avgTurnaroundAll != null ? `${avgTurnaroundAll.toFixed(1)} วัน` : "-" },
    ],
    logo: true,
    callouts: topOutlierInsight(
      turnaroundRows.map((r) => ({ name: r.vendorLabel, value: r.avgTurnaroundDays as number })),
      { subject: "ร้าน/ศูนย์ซ่อมที่ช้าที่สุด", unit: "วัน" }
    ),
    charts: [
      { type: "ranked" as const, heading: "ค่าซ่อมรวมแยกตามร้าน", items: displayRows.map((r) => ({ name: r.vendorLabel, count: Math.round(r.totalCost) })) },
    ],
    appendix: true,
    table: {
      heading: `ตารางเปรียบเทียบร้านซ่อม (${excelRows.length})`,
      columns: pdfCols,
      colFlex: pdfColFlex,
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  };

  return (
    <div className="flex flex-col">
      <div className="no-print"><TopBar title="คะแนนร้านซ่อม (Vendor Scorecard)" subtitle="เปรียบเทียบความน่าเชื่อถือของร้าน/ศูนย์ซ่อมแต่ละแห่ง" /></div>
      <div className="flex-1 space-y-6 p-6">
        <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="no-print w-fit" />
        <ReportToolbar basePath="/reports/vendors" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="vendor-scorecard" pdfSpec={pdfSpec} pdfName="vendor-scorecard" />
        <div className="screen-only space-y-6">
          <section className="space-y-4">
            <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">สรุปภาพรวม</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Stat icon={Store} label="ร้าน/ศูนย์ซ่อม" value={displayRows.length.toLocaleString("th-TH")} sub={`${tickets.length} ใบงาน`} />
              <Stat icon={Wrench} label="ค่าซ่อมรวม" value={formatCurrency(totalCost)} />
              <Stat icon={Clock} label="เวลาซ่อมเฉลี่ย" value={avgTurnaroundAll != null ? `${avgTurnaroundAll.toFixed(1)} วัน` : "-"} />
              <Stat
                icon={Repeat}
                label="ซ่อมซ้ำสูงสุด (30 วัน)"
                value={worstRecurrence?.recurrenceRatePercent != null ? `${worstRecurrence.recurrenceRatePercent.toFixed(0)}%` : "-"}
                sub={worstRecurrence?.vendorLabel}
              />
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">เปรียบเทียบร้านซ่อมรายแห่ง</h2>
            <VendorScorecardTable rows={displayRows} />
          </section>
        </div>

        <div className="print-only print-root">
          <div className="mb-4 border-b-2 border-primary/50 pb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-manrope text-lg font-bold">รายงานคะแนนร้านซ่อม (Vendor Scorecard)</h1>
                <p className="text-sm text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b> · {range.label}</p>
                <p className="mt-0.5">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
              </div>
            </div>
          </div>
          <table className="w-full text-2xs">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1">ร้าน/ศูนย์ซ่อม</th><th className="py-1 text-right">จำนวนใบ</th><th className="py-1 text-right">ค่าซ่อมรวม</th><th className="py-1 text-right">เวลาเฉลี่ย(วัน)</th><th className="py-1 text-right">% ซ่อมซ้ำ</th>
            </tr></thead>
            <tbody>
              {displayRows.map((r) => (
                <tr key={r.vendorKey} className="border-b border-border/50">
                  <td className="py-1">{r.vendorLabel}</td>
                  <td className="py-1 text-right tabular-nums">{r.ticketCount}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(r.totalCost)}</td>
                  <td className="py-1 text-right tabular-nums">{r.avgTurnaroundDays != null ? r.avgTurnaroundDays.toFixed(1) : "-"}</td>
                  <td className="py-1 text-right tabular-nums">{r.recurrenceRatePercent != null ? `${r.recurrenceRatePercent.toFixed(0)}%` : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
