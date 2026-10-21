export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { resolveRange, PERIOD_LABEL, trailingMonthsRangeTh, trailingMonthKeysTh, monthKeyTh } from "@/lib/report-range";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { StockReportNxView, type FlowSummary, type ReportMoveRow, type StatementViewRow } from "@/components/stock/stock-report-nx-view";
import { buildStatement, flowOf, txnValue, type FlowKey } from "@/lib/stock/stock-report.pure";
import { stockLevel } from "@/lib/stock/stock-view.pure";
import { formatDate, formatDateTime, formatCurrency, TH_TIME_ZONE } from "@/lib/utils";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import { previousRange, compareDelta } from "@/lib/report-compare";
import { viewGate } from "@/components/layout/require-view";

const TXN_TH: Record<string, string> = { receive: "รับเข้า", issue: "เบิกออก", return: "คืนเข้าคลัง", adjust: "ปรับยอด", issue_cancelled: "เบิกออก (ยกเลิกแล้ว)", cancel: "ยกเลิกรายการเบิก" };
const TXN_COLOR: Record<string, string> = { receive: "var(--nx-ok)", issue: "var(--nx-text)", return: "var(--nx-info)", adjust: "var(--nx-warn)", issue_cancelled: "var(--nx-muted)", cancel: "var(--nx-info)" };
const SHORT_DATE = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: TH_TIME_ZONE });
const TIME = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: TH_TIME_ZONE });

/**
 * รายงานรับ-จ่ายของคลังอุปกรณ์สิ้นเปลือง — หน้าจอ: components/stock/stock-report-nx-view.tsx
 * ตัวเลขของแถบสรุป งบรายรายการ และ PDF มาจาก lib/stock/stock-report.pure.ts ชุดเดียวกัน
 * ยกมา/ปลายงวดใช้ balanceAfter ที่บันทึกไว้กับรายการ (ดู buildStatement)
 */
export default async function StockReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  const sp = await searchParams;
  const range = resolveRange(sp);
  const prev = previousRange(range); // การ์ดตัวเลขใน PDF เทียบงวดก่อนที่ยาวเท่ากัน

  const trendWindow = trailingMonthsRangeTh(12);
  const [operator, items, txns, openingRows, trendTxns, prevTxns] = await Promise.all([
    getOperator(),
    prisma.stockItem.findMany({ select: { id: true, name: true, unit: true, unitPrice: true, reorderLevel: true, isActive: true }, orderBy: { name: "asc" } }),
    prisma.stockTransaction.findMany({
      where: { txnDate: { gte: range.from, lte: range.to } },
      include: {
        stockItem: { select: { name: true, unit: true, brand: true, model: true, unitPrice: true } },
        employee: { select: { fullName: true } },
        department: { select: { name: true } },
        createdAsset: { select: { assetId: true } },
        vendor: { select: { name: true } },
        repairTicket: { select: { ticketNo: true } },
      },
      orderBy: [{ txnDate: "desc" }, { id: "desc" }],
    }),
    // ยกมา = คงเหลือหลังรายการสุดท้ายก่อนช่วง — เรียงใหม่สุดก่อนแล้วเก็บแถวแรกของแต่ละรายการ
    prisma.stockTransaction.findMany({
      where: { txnDate: { lt: range.from } },
      distinct: ["stockItemId"],
      select: { stockItemId: true, balanceAfter: true },
      orderBy: [{ txnDate: "desc" }, { id: "desc" }],
    }),
    prisma.stockTransaction.findMany({
      where: { txnDate: { gte: trendWindow.from, lte: trendWindow.to } },
      select: { txnDate: true, txnType: true, quantity: true },
    }),
    // งวดก่อน: รายการเคลื่อนไหวของช่วงก่อนหน้า (แยกประเภทด้วย flowOf ตัวเดียวกัน)
    prisma.stockTransaction.findMany({ where: { txnDate: { gte: prev.from, lte: prev.to } } }),
  ]);

  // เลขที่คำขอเบิก — StockTransaction เก็บแค่ id ของรายการ (ไม่ทำ Prisma relation ตามแบบ
  // ProcurementRequestItem.oldAssetId/createdAssetId) ต้อง batch-fetch เอาทีหลังผ่าน relation
  // request ที่มีอยู่แล้วบน ProcurementRequestItem
  const procItemIds = [...new Set(txns.map((t) => t.procurementRequestItemId).filter((id): id is number => id != null))];
  const procItems = procItemIds.length
    ? await prisma.procurementRequestItem.findMany({ where: { id: { in: procItemIds } }, select: { id: true, request: { select: { requestNo: true } } } })
    : [];
  const requestNoOf = new Map(procItems.map((i) => [i.id, i.request.requestNo]));

  const priceOf = new Map(items.map((i) => [i.id, i.unitPrice != null ? Number(i.unitPrice) : null]));
  const valueOf = (t: (typeof txns)[number]) => txnValue(t.quantity, t.unitPrice != null ? Number(t.unitPrice) : null, priceOf.get(t.stockItemId) ?? null);

  // แถบสรุป
  const flows: Record<FlowKey, FlowSummary> = { in: { count: 0, qty: 0, value: 0 }, int: { count: 0, qty: 0, value: 0 }, cus: { count: 0, qty: 0, value: 0 }, oth: { count: 0, qty: 0, value: 0 } };
  for (const t of txns) {
    const f = flows[flowOf(t)];
    f.count += 1; f.qty += t.quantity; f.value += valueOf(t);
  }
  const prevFlows: Record<FlowKey, FlowSummary> = { in: { count: 0, qty: 0, value: 0 }, int: { count: 0, qty: 0, value: 0 }, cus: { count: 0, qty: 0, value: 0 }, oth: { count: 0, qty: 0, value: 0 } };
  for (const t of prevTxns) {
    const f = prevFlows[flowOf(t)];
    f.count += 1; f.qty += t.quantity; f.value += txnValue(t.quantity, t.unitPrice != null ? Number(t.unitPrice) : null, priceOf.get(t.stockItemId) ?? null);
  }
  const pc = (cur: number, prevN: number, money = false) =>
    compareDelta(cur, prevTxns.length ? prevN : null, { word: prev.word, format: money ? (n) => formatCurrency(n) : undefined });
  const other = {
    returns: txns.filter((t) => t.txnType === "return").length,
    adjusts: txns.filter((t) => t.txnType === "adjust").length,
    cancels: txns.filter((t) => t.txnType === "cancel").length,
  };

  // งบรายรายการ — รายการที่ใช้งานอยู่ทั้งหมด และรายการที่เลิกใช้แล้วแต่ขยับในช่วงนี้
  const openingByItem = new Map<number, number>();
  for (const r of openingRows) if (!openingByItem.has(r.stockItemId)) openingByItem.set(r.stockItemId, r.balanceAfter);
  const movedIds = new Set(txns.map((t) => t.stockItemId));
  const listed = items.filter((i) => i.isActive || movedIds.has(i.id));
  const itemOf = new Map(listed.map((i) => [i.id, i]));
  const statement: StatementViewRow[] = buildStatement(
    listed.map((i) => i.id),
    txns.map((t) => ({ id: t.id, stockItemId: t.stockItemId, txnType: t.txnType, issueType: t.issueType, quantity: t.quantity, balanceAfter: t.balanceAfter, day: t.txnDate.getTime(), value: valueOf(t) })),
    openingByItem,
  ).map((s) => {
    const it = itemOf.get(s.stockItemId)!;
    return { id: it.id, name: it.name, unit: it.unit, opening: s.opening, received: s.received, issuedInternal: s.issuedInternal, issuedCustomer: s.issuedCustomer, other: s.other, closing: s.closing, issuedValue: s.issuedValue, lines: s.lines, level: stockLevel(s.closing, it.reorderLevel) };
  }).sort((a, b) => (b.issuedInternal + b.issuedCustomer) - (a.issuedInternal + a.issuedCustomer) || b.received - a.received || a.name.localeCompare(b.name, "th"));

  // รายการเคลื่อนไหว
  const recipient = (t: (typeof txns)[number]) => t.issueType === "customer" ? (t.recipientOrg ?? "") : [t.employee?.fullName ?? t.recipientName, t.department?.name].filter(Boolean).join(" · ");
  const moves: ReportMoveRow[] = txns.map((t, idx) => {
    const isIssue = t.txnType === "issue" || t.txnType === "issue_cancelled";
    const requestNo = t.procurementRequestItemId != null ? requestNoOf.get(t.procurementRequestItemId) : undefined;
    const refs = [
      requestNo ? { label: requestNo, href: `/procurement/${requestNo}` } : null,
      t.repairTicket ? { label: t.repairTicket.ticketNo, href: `/repairs/${t.repairTicket.ticketNo}` } : null,
      t.createdAsset ? { label: t.createdAsset.assetId, href: `/assets/item/${t.createdAsset.assetId}` } : null,
    ].filter((r): r is { label: string; href: string } => r !== null);
    return {
      id: t.id, itemId: t.stockItemId, itemName: t.stockItem?.name ?? "-", unit: t.stockItem?.unit ?? "",
      flow: flowOf(t),
      label: t.txnType === "adjust" ? `ปรับยอดเป็น ${t.balanceAfter.toLocaleString("en-US")}`
        : t.txnType === "issue" ? (t.issueType === "customer" ? "จ่ายให้ลูกค้า" : "จ่ายใช้ในองค์กร")
        : t.txnType === "issue_cancelled" ? "จ่ายออก (ยกเลิกแล้ว)" : (TXN_TH[t.txnType] ?? t.txnType),
      where: isIssue ? (t.repairTicket && t.issueType !== "customer" ? "เข้าใบซ่อม" : recipient(t)) : [t.vendor?.name, t.employee?.fullName, t.note].filter(Boolean).join(" · "),
      color: t.txnType === "issue" && t.issueType === "customer" ? "var(--nxr-violet)" : (TXN_COLOR[t.txnType] ?? "var(--nx-muted)"),
      date: SHORT_DATE.format(t.txnDate), time: TIME.format(t.createdAt),
      side: t.txnType === "adjust" ? 0 : isIssue ? -1 : 1,
      voided: t.txnType === "issue_cancelled",
      quantity: t.quantity, balanceAfter: t.balanceAfter, order: txns.length - idx, refs,
    };
  });

  // รับ-จ่ายรายเดือน 12 เดือนล่าสุด — bucket ตาม txnDate เดียวกับตัวกรองช่วงเวลาของหน้า แสดงเฉพาะเดือนที่มีรายการ
  const monthAgg = new Map<string, { received: number; issued: number; lines: number }>();
  for (const t of trendTxns) {
    const key = monthKeyTh(t.txnDate).key;
    const m = monthAgg.get(key) ?? { received: 0, issued: 0, lines: 0 };
    m.lines += 1;
    if (t.txnType === "receive") m.received += t.quantity;
    else if (t.txnType === "issue") m.issued += t.quantity;
    monthAgg.set(key, m);
  }
  const months = trailingMonthKeysTh(12).filter((m) => monthAgg.has(m.key)).map((m) => ({ key: m.key, label: m.label, ...monthAgg.get(m.key)! })).reverse();

  // จ่ายออกมากสุดในช่วง
  const byItem = statement.filter((s) => s.issuedInternal + s.issuedCustomer > 0)
    .map((s) => ({ id: s.id, name: s.name, unit: s.unit, qty: s.issuedInternal + s.issuedCustomer, value: s.issuedValue }))
    .sort((a, b) => b.qty - a.qty);

  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";
  const generatedAt = formatDateTime(new Date());
  const closingUnits = statement.reduce((s, r) => s + r.closing, 0);
  const pdfSpec = {
    title: "รายงานคลังอุปกรณ์สิ้นเปลือง",
    org: ORG,
    docSlug: "stock",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt,
    filterSummary: `ช่วงเวลา: ${periodLabel} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    logo: true,
    kpis: [
      { label: "รายการเคลื่อนไหว", value: `${txns.length}`, ...pc(txns.length, prevTxns.length) },
      { label: "รับเข้า (หน่วย)", value: `${flows.in.qty}`, ...pc(flows.in.qty, prevFlows.in.qty) },
      { label: "จ่ายใช้ในองค์กร (หน่วย)", value: `${flows.int.qty}`, ...pc(flows.int.qty, prevFlows.int.qty) },
      { label: "จ่ายให้ลูกค้า (หน่วย)", value: `${flows.cus.qty}`, ...pc(flows.cus.qty, prevFlows.cus.qty) },
      { label: "คงเหลือปลายงวด (หน่วย)", value: `${closingUnits}` },
      { label: "มูลค่ารับเข้า", value: formatCurrency(flows.in.value), ...pc(flows.in.value, prevFlows.in.value, true) },
      { label: "มูลค่าจ่าย · ในองค์กร", value: formatCurrency(flows.int.value), ...pc(flows.int.value, prevFlows.int.value, true) },
      { label: "มูลค่าจ่าย · ลูกค้า", value: formatCurrency(flows.cus.value), ...pc(flows.cus.value, prevFlows.cus.value, true) },
    ],
    callouts: topOutlierInsight(byItem.map((i) => ({ name: i.name, value: i.qty })), { subject: "รายการที่เบิกถี่ผิดปกติ" }),
    charts: byItem.length ? [{ type: "ranked" as const, heading: "เบิกออกมากสุด (หน่วย)", items: byItem.slice(0, 10).map((i) => ({ name: i.name, count: i.qty })) }] : undefined,
    appendix: true,
    appendixOrientation: "landscape" as const,
    table: {
      heading: `รายการเคลื่อนไหว (${txns.length})`,
      columns: ["วันที่", "รายการ", "ยี่ห้อ/รุ่น", "ประเภท", "จำนวน", "ราคา/หน่วย", "ผู้รับ/ปลายทาง", "Asset ID", "เลขที่คำขอ"],
      colFlex: [1.1, 1.6, 1.3, 1.1, 0.7, 1, 1.6, 1.1, 1.1],
      rows: txns.map((t) => {
        const unitPrice = t.unitPrice != null ? Number(t.unitPrice) : priceOf.get(t.stockItemId) ?? null;
        return [
          formatDate(t.txnDate),
          t.stockItem?.name ?? "-",
          [t.stockItem?.brand, t.stockItem?.model].filter(Boolean).join(" ") || "-",
          `${TXN_TH[t.txnType] ?? t.txnType}${t.txnType === "issue" ? (t.issueType === "customer" ? " · ลูกค้า" : " · ในองค์กร") : ""}`,
          `${t.quantity} ${t.stockItem?.unit ?? ""}`.trim(),
          unitPrice != null ? formatCurrency(unitPrice) : "-",
          t.issueType === "customer" ? (t.recipientOrg ?? "-") : (t.employee?.fullName ?? t.recipientName ?? t.department?.name ?? "-"),
          t.createdAsset?.assetId ?? "-",
          (t.procurementRequestItemId != null ? requestNoOf.get(t.procurementRequestItemId) : null) ?? "-",
        ];
      }),
    },
  };

  return (
    <PageShell subnav={<StockSubnav />} title="รายงานรับ-จ่ายของคลัง" subtitle={`${periodLabel} · ${range.label}`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <StockReportNxView
            toolbar={<NxReportToolbar basePath="/stock/report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="stock-report" />}
            periodLabel={periodLabel} rangeLabel={range.label} generatedAt={generatedAt}
            flows={flows} other={other} statement={statement} moves={moves} months={months} top={byItem.slice(0, 6)}
          />
        </div>
      </div>
    </PageShell>
  );
}
