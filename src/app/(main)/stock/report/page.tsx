export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL, trailingMonthsRangeTh, trailingMonthKeysTh, monthKeyTh } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { ReportStatCard } from "@/components/reports/report-stat-card";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { formatDate, formatDateTime, formatCurrency, TH_TIME_ZONE } from "@/lib/utils";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

const TXN_TH: Record<string, string> = { receive: "รับเข้า", issue: "เบิกออก", return: "คืน", adjust: "ปรับยอด", issue_cancelled: "เบิกออก (ยกเลิกแล้ว)", cancel: "ยกเลิกรายการเบิก" };

export default async function StockReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  const trendWindow = trailingMonthsRangeTh(12);
  const [operator, txns, trendTxns] = await Promise.all([
    getOperator(),
    prisma.stockTransaction.findMany({
      where: { txnDate: { gte: range.from, lte: range.to } },
      include: {
        stockItem: { select: { name: true, unit: true, brand: true, model: true, unitPrice: true } },
        employee: { select: { fullName: true } },
        department: { select: { name: true } },
        createdAsset: { select: { assetId: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.stockTransaction.findMany({
      where: { txnDate: { gte: trendWindow.from, lte: trendWindow.to } },
      select: { txnDate: true, txnType: true, issueType: true, quantity: true, stockItem: { select: { unitPrice: true } } },
    }),
  ]);

  // เลขที่คำขอเบิก — StockTransaction เก็บแค่ id ของรายการ (ไม่ทำ Prisma relation ตามแบบ
  // ProcurementRequestItem.oldAssetId/createdAssetId) ต้อง batch-fetch เอาทีหลังผ่าน relation
  // request ที่มีอยู่แล้วบน ProcurementRequestItem
  const procItemIds = [...new Set(txns.map((t) => t.procurementRequestItemId).filter((id): id is number => id != null))];
  const procItems = procItemIds.length
    ? await prisma.procurementRequestItem.findMany({ where: { id: { in: procItemIds } }, select: { id: true, request: { select: { requestNo: true } } } })
    : [];
  const requestNoOf = new Map(procItems.map((i) => [i.id, i.request.requestNo]));

  function fmtTime(d: Date) {
    return new Date(d).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });
  }

  const issues = txns.filter((t) => t.txnType === "issue");
  const internal = issues.filter((t) => t.issueType !== "customer").length;
  const customer = issues.filter((t) => t.issueType === "customer").length;
  const received = txns.filter((t) => t.txnType === "receive").reduce((s, t) => s + t.quantity, 0);
  const issuedQty = issues.reduce((s, t) => s + t.quantity, 0);

  // มูลค่า (ประมาณจากราคาต่อหน่วยปัจจุบันของแต่ละรายการ — บางรายการไม่มีราคาคิดเป็น 0)
  const lineValue = (t: (typeof txns)[number]) => t.quantity * Number(t.stockItem?.unitPrice ?? 0);
  const receivedValue = txns.filter((t) => t.txnType === "receive").reduce((s, t) => s + lineValue(t), 0);
  const issuedValueInternal = issues.filter((t) => t.issueType !== "customer").reduce((s, t) => s + lineValue(t), 0);
  const issuedValueCustomer = issues.filter((t) => t.issueType === "customer").reduce((s, t) => s + lineValue(t), 0);
  // แนวโน้มรายเดือน 12 เดือนล่าสุด — bucket ตาม txnDate เดียวกับตัวกรองช่วงเวลาของหน้า
  const trendMonths = trailingMonthKeysTh(12);
  const monthIndex = new Map(trendMonths.map((m, i) => [m.key, i]));
  const zeroSeries = () => trendMonths.map(() => 0);
  const txnSeries = zeroSeries(), issueSeries = zeroSeries(), internalSeries = zeroSeries(), customerSeries = zeroSeries();
  const receivedQtySeries = zeroSeries(), receivedValueSeries = zeroSeries(), issuedValueInternalSeries = zeroSeries(), issuedValueCustomerSeries = zeroSeries();
  for (const t of trendTxns) {
    const idx = monthIndex.get(monthKeyTh(t.txnDate).key);
    if (idx === undefined) continue;
    const value = t.quantity * Number(t.stockItem?.unitPrice ?? 0);
    txnSeries[idx]++;
    if (t.txnType === "issue") {
      issueSeries[idx]++;
      if (t.issueType === "customer") { customerSeries[idx]++; issuedValueCustomerSeries[idx] += value; }
      else { internalSeries[idx]++; issuedValueInternalSeries[idx] += value; }
    } else if (t.txnType === "receive") {
      receivedQtySeries[idx] += t.quantity;
      receivedValueSeries[idx] += value;
    }
  }
  const toTrend = (series: number[]) => trendMonths.map((m, i) => ({ key: m.key, label: m.label, value: series[i] }));

  const valueCards = [
    { label: "มูลค่ารับเข้า", value: formatCurrency(receivedValue), accent: "hsl(var(--violet))", trend: toTrend(receivedValueSeries), direction: "neutral" as const },
    { label: "มูลค่าเบิก · ในองค์กร", value: formatCurrency(issuedValueInternal), accent: "hsl(var(--primary))", trend: toTrend(issuedValueInternalSeries), direction: "neutral" as const },
    { label: "มูลค่าเบิก · ลูกค้า", value: formatCurrency(issuedValueCustomer), accent: "hsl(var(--violet))", trend: toTrend(issuedValueCustomerSeries), direction: "neutral" as const },
  ];

  // เบิกออกแยกตามรายการ
  const itemMap = new Map<string, number>();
  for (const t of issues) { const k = t.stockItem?.name ?? "-"; itemMap.set(k, (itemMap.get(k) ?? 0) + t.quantity); }
  const byItem = Array.from(itemMap.entries()).map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty);

  const summary: { label: string; value: string; accent: string; trend?: ReturnType<typeof toTrend>; direction?: "goodUp" | "goodDown" | "neutral" }[] = [
    { label: "รายการเคลื่อนไหว", value: `${txns.length}`, accent: "hsl(var(--violet))", trend: toTrend(txnSeries), direction: "neutral" },
    { label: "เบิกออก (ครั้ง)", value: `${issues.length}`, accent: "hsl(var(--warm))", trend: toTrend(issueSeries), direction: "neutral" },
    { label: "ใช้ในองค์กร", value: `${internal}`, accent: "hsl(var(--primary))", trend: toTrend(internalSeries), direction: "neutral" },
    { label: "ให้ลูกค้า", value: `${customer}`, accent: "hsl(var(--violet))", trend: toTrend(customerSeries), direction: "neutral" },
    { label: "รับเข้า (หน่วย)", value: `${received}`, accent: "hsl(var(--violet))", trend: toTrend(receivedQtySeries), direction: "goodUp" },
  ];

  const pdfSpec = {
    title: "รายงานคลังอุปกรณ์สิ้นเปลือง",
    org: ORG,
    docSlug: "stock",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: [...summary, ...valueCards].map((s) => ({ label: s.label, value: s.value })),
    callouts: topOutlierInsight(byItem.map((i) => ({ name: i.name, value: i.qty })), { subject: "รายการที่เบิกถี่ผิดปกติ" }),
    charts: byItem.length ? [{ type: "ranked" as const, heading: "เบิกออกมากสุด (หน่วย)", items: byItem.slice(0, 10).map((i) => ({ name: i.name, count: i.qty })) }] : undefined,
    appendix: true,
    appendixOrientation: "landscape" as const,
    table: {
      heading: `รายการเคลื่อนไหว (${txns.length})`,
      columns: ["วันที่", "รายการ", "ยี่ห้อ/รุ่น", "ประเภท", "จำนวน", "ราคา/หน่วย", "ผู้รับ/ปลายทาง", "Asset ID", "เลขที่คำขอ"],
      colFlex: [1.1, 1.6, 1.3, 1.1, 0.7, 1, 1.6, 1.1, 1.1],
      rows: txns.map((t) => [
        formatDate(t.txnDate),
        t.stockItem?.name ?? "-",
        [t.stockItem?.brand, t.stockItem?.model].filter(Boolean).join(" ") || "-",
        `${TXN_TH[t.txnType] ?? t.txnType}${t.txnType === "issue" ? (t.issueType === "customer" ? " · ลูกค้า" : " · ในองค์กร") : ""}`,
        `${t.quantity} ${t.stockItem?.unit ?? ""}`.trim(),
        t.stockItem?.unitPrice != null ? formatCurrency(Number(t.stockItem.unitPrice)) : "-",
        t.issueType === "customer" ? (t.recipientOrg ?? "-") : (t.employee?.fullName ?? t.recipientName ?? t.department?.name ?? "-"),
        t.createdAsset?.assetId ?? "-",
        (t.procurementRequestItemId != null ? requestNoOf.get(t.procurementRequestItemId) : null) ?? "-",
      ]),
    },
  };

  return (
    <div className="flex flex-col p-6">
      <div className="no-print mb-3"><StockSubnav /></div>
      <ReportToolbar basePath="/stock/report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="stock-report" />

      <div className="print-root mt-4 overflow-hidden rounded-xl border border-border bg-card text-foreground print:border-0">
        {/* Header band */}
        <div className="relative overflow-hidden border-b-4 border-primary/60 bg-gradient-to-r from-primary/10 via-card to-card px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary print:border print:border-primary/30">
                <span className="text-xl">📦</span>
              </div>
              <div>
                <h1 className="font-manrope text-xl font-bold tracking-tight">รายงานคลังอุปกรณ์สิ้นเปลือง</h1>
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
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {summary.map((s) => (
            <ReportStatCard key={s.label} label={s.label} value={s.value} accent={s.accent} trend={s.trend} direction={s.direction} />
          ))}
        </div>

        {/* มูลค่า (ประมาณการ) */}
        <div className="mb-1.5 flex items-baseline gap-2">
          <h2 className="text-sm font-semibold">มูลค่า</h2>
          <span className="text-2xs text-muted-foreground">* ประมาณจากราคาต่อหน่วยปัจจุบัน · รายการที่ไม่ระบุราคาคิดเป็น 0</span>
        </div>
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {valueCards.map((s) => (
            <ReportStatCard key={s.label} label={s.label} value={s.value} accent={s.accent} trend={s.trend} direction={s.direction} />
          ))}
        </div>

        {byItem.length > 0 && (
          <div className="mb-5">
            <h2 className="mb-2 text-sm font-semibold">เบิกออกมากสุด (รวม {issuedQty} หน่วย)</h2>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[280px] text-xs">
                <thead><tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground"><th className="px-3 py-2">รายการ</th><th className="px-3 py-2 text-right">จำนวนเบิก</th></tr></thead>
                <tbody>
                  {byItem.slice(0, 15).map((i, idx) => (
                    <tr key={i.name} className={idx % 2 ? "bg-foreground/[0.015]" : ""}><td className="px-3 py-2">{i.name}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{i.qty}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <h2 className="mb-2 text-sm font-semibold">รายการเคลื่อนไหว ({txns.length})</h2>
        {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); print ใช้ตารางเสมอ */}
        <div className="hidden overflow-x-auto rounded-xl border border-border sm:block print:block">
          <table className="w-full text-xs">
            <thead><tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground">
              <th className="px-3 py-2 whitespace-nowrap">วันที่ / เวลา</th>
              <th className="px-3 py-2">รายการ</th>
              <th className="px-3 py-2">ยี่ห้อ / รุ่น</th>
              <th className="px-3 py-2">ประเภท</th>
              <th className="px-3 py-2 text-center">จำนวน</th>
              <th className="px-3 py-2 text-right">ราคา/หน่วย</th>
              <th className="px-3 py-2">ผู้รับ / ปลายทาง</th>
              <th className="px-3 py-2">Asset ID</th>
              <th className="px-3 py-2">เลขที่คำขอ</th>
            </tr></thead>
            <tbody>
              {txns.map((t, idx) => (
                <tr key={t.id} className={`align-top ${idx % 2 ? "bg-foreground/[0.015]" : ""}`}>
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(t.txnDate)}<span className="ml-1 text-muted-foreground">{fmtTime(t.createdAt)}</span></td>
                  <td className="px-3 py-2 font-medium">{t.stockItem?.name ?? "-"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{[t.stockItem?.brand, t.stockItem?.model].filter(Boolean).join(" ") || "-"}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold ${t.txnType === "issue" ? "bg-warm/15 text-warm" : t.txnType === "receive" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
                      {TXN_TH[t.txnType] ?? t.txnType}{t.txnType === "issue" ? (t.issueType === "customer" ? " · ลูกค้า" : " · ในองค์กร") : ""}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center font-semibold tabular-nums">{t.quantity} <span className="font-normal text-muted-foreground">{t.stockItem?.unit ?? ""}</span></td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{t.stockItem?.unitPrice != null ? formatCurrency(Number(t.stockItem.unitPrice)) : "-"}</td>
                  <td className="px-3 py-2">{t.issueType === "customer" ? (t.recipientOrg ?? "-") : (t.employee?.fullName ?? t.recipientName ?? t.department?.name ?? "-")}</td>
                  <td className="px-3 py-2 font-mono text-primary">{t.createdAsset?.assetId ?? "-"}</td>
                  <td className="px-3 py-2 font-mono">
                    {t.procurementRequestItemId != null && requestNoOf.get(t.procurementRequestItemId) ? (
                      <Link href={`/procurement/${requestNoOf.get(t.procurementRequestItemId)}`} className="text-primary hover:underline">{requestNoOf.get(t.procurementRequestItemId)}</Link>
                    ) : "-"}
                  </td>
                </tr>
              ))}
              {txns.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-muted-foreground">ไม่มีการเคลื่อนไหวในช่วงนี้</td></tr>}
            </tbody>
          </table>
        </div>

        {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง ไม่พิมพ์ (มีตารางให้พิมพ์แล้วด้านบน) */}
        <div className="no-print space-y-2 sm:hidden">
          {txns.length === 0 ? (
            <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่มีการเคลื่อนไหวในช่วงนี้</p>
          ) : (
            txns.map((t) => (
              <div key={t.id} className="space-y-1.5 rounded-xl border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-2xs text-muted-foreground">{formatDate(t.txnDate)} {fmtTime(t.createdAt)}</span>
                  <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-2xs font-semibold ${t.txnType === "issue" ? "bg-warm/15 text-warm" : t.txnType === "receive" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
                    {TXN_TH[t.txnType] ?? t.txnType}{t.txnType === "issue" ? (t.issueType === "customer" ? " · ลูกค้า" : " · ในองค์กร") : ""}
                  </span>
                </div>
                <p className="text-xs font-medium text-foreground">{t.stockItem?.name ?? "-"}</p>
                <p className="text-2xs text-muted-foreground">{[t.stockItem?.brand, t.stockItem?.model].filter(Boolean).join(" ") || "-"}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-1.5 text-xs">
                  <span className="font-semibold tabular-nums text-foreground">{t.quantity} <span className="font-normal text-muted-foreground">{t.stockItem?.unit ?? ""}</span></span>
                  <span className="tabular-nums text-muted-foreground">{t.stockItem?.unitPrice != null ? formatCurrency(Number(t.stockItem.unitPrice)) : "-"}</span>
                </div>
                <p className="text-2xs text-muted-foreground">{t.issueType === "customer" ? (t.recipientOrg ?? "-") : (t.employee?.fullName ?? t.recipientName ?? t.department?.name ?? "-")}</p>
                {t.createdAsset?.assetId && <p className="font-mono text-2xs text-primary">{t.createdAsset.assetId}</p>}
                {t.procurementRequestItemId != null && requestNoOf.get(t.procurementRequestItemId) && (
                  <Link href={`/procurement/${requestNoOf.get(t.procurementRequestItemId)}`} className="block font-mono text-2xs text-primary hover:underline">
                    {requestNoOf.get(t.procurementRequestItemId)}
                  </Link>
                )}
              </div>
            ))
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
