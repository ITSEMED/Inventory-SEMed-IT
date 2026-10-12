import { pdfCellText } from "@/lib/export/pdf-cell";
import { prisma } from "@/lib/prisma";
import type { CSSProperties, ReactNode } from "react";
import { PageShell } from "@/components/layout/page-shell";
import { VendorSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { DataPage } from "@/components/settings/nx-data-parts";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { OpsPrintButton } from "@/components/reports/nx-ops-table";
import { VendorScorecardTable, type VendorScorecardDisplayRow } from "@/components/reports/vendor-scorecard-table";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { buildVendorScorecard, type VendorTicketInput } from "@/lib/utils/vendor-scorecard";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import "@/components/reports/nx-reports.css";
import "@/components/reports/nx-report-ops.css";

export const dynamic = "force-dynamic";

const TITLE = "คะแนนร้านซ่อม (Vendor Scorecard)";
const SUBTITLE = "เปรียบเทียบความน่าเชื่อถือของร้าน/ศูนย์ซ่อมแต่ละแห่ง";

/**
 * โครงหน้า — เหมือน <ReportPage> แต่มีแถบแท็บของหมวดผู้ให้บริการ (ReportPage ไม่รับ subnav) จึงไม่มีปุ่มกลับ
 * แถบแท็บห่อ .no-print และรากใส่ nxop-doc: ตอนพิมพ์เหลือเฉพาะเอกสาร .print-root (nx-report-ops.css)
 */
function Shell({ sub, actions, children }: { sub: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <PageShell title={TITLE} subtitle={SUBTITLE} subnav={<div className="no-print"><VendorSubnav /></div>}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <DataPage className="nxrt nxop nxop-doc" back={null} title={TITLE} sub={sub} actions={actions}>
            {children}
          </DataPage>
        </div>
      </div>
    </PageShell>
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

  const rangeText = `${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`;

  if (tickets.length === 0) {
    return (
      <Shell sub={`${rangeText} · ยังไม่มีใบซ่อม`} actions={<OpsPrintButton />}>
        <NxReportToolbar basePath="/reports/vendors" period={range.period} from={sp.from} to={sp.to} />
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-empty">
            <b>ยังไม่มีข้อมูลใบซ่อมในช่วงที่เลือก</b>
            ระบบจะเปรียบเทียบร้านซ่อมเมื่อมีประวัติใบซ่อมสะสม
          </div>
        </section>
      </Shell>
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
    <Shell sub={`${rangeText} · ${displayRows.length.toLocaleString("th-TH")} ร้าน ${tickets.length.toLocaleString("th-TH")} ใบงาน`}>
      <NxReportToolbar basePath="/reports/vendors" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="vendor-scorecard" pdfSpec={pdfSpec} pdfName="vendor-scorecard" />
      <div className="screen-only" style={{ display: "grid", gap: 22, minWidth: 0 }}>
          <div className="nxdm-sec">
            <h2>สรุปภาพรวม</h2>
            <div className="nxdm-tiles" style={{ "--n": 4 } as CSSProperties}>
              <section className="nx-card nx-still nxdm-tile">
                <h3>ร้าน/ศูนย์ซ่อม</h3>
                <strong>{displayRows.length.toLocaleString("th-TH")}</strong>
                <small>{tickets.length} ใบงาน</small>
              </section>
              <section className="nx-card nx-still nxdm-tile">
                <h3>ค่าซ่อมรวม</h3>
                <strong className="md">{formatCurrency(totalCost)}</strong>
              </section>
              <section className="nx-card nx-still nxdm-tile">
                <h3>เวลาซ่อมเฉลี่ย</h3>
                <strong>{avgTurnaroundAll != null ? <>{avgTurnaroundAll.toFixed(1)}<span>วัน</span></> : "-"}</strong>
              </section>
              <section className="nx-card nx-still nxdm-tile">
                <h3>ซ่อมซ้ำสูงสุด (30 วัน)</h3>
                <strong>{worstRecurrence?.recurrenceRatePercent != null ? `${worstRecurrence.recurrenceRatePercent.toFixed(0)}%` : "-"}</strong>
                {worstRecurrence?.vendorLabel && <small>{worstRecurrence.vendorLabel}</small>}
              </section>
            </div>
          </div>

          <div className="nxdm-sec">
            <h2>เปรียบเทียบร้านซ่อมรายแห่ง</h2>
            <VendorScorecardTable rows={displayRows} />
          </div>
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
    </Shell>
  );
}
