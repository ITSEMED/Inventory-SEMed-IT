import { pdfCellText } from "@/lib/export/pdf-cell";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { BarReport, BudgetForecastChart } from "@/components/reports/lazy-charts";
import { PeriodReport, type PeriodEvent } from "@/components/reports/period-report";
import { DepreciationSummary } from "@/components/reports/depreciation-summary";
import { AssetDepreciationTable, type DepreciationRow } from "@/components/reports/asset-depreciation-table";
import { formatCurrency, formatDateTime, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { calcNBV, getUsefulLife, forecastBudget } from "@/lib/utils/depreciation";
import { Wallet, Package, Wrench, TrendingUp, ArrowRightLeft, Users2, ShoppingCart } from "lucide-react";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { StatDetailDialog, type StatItem } from "@/components/dashboard/stat-detail-dialog";
import { pendingShareInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Wallet; label: string; value: string; sub?: string }) {
  return (
    <Card className="surface p-5">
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

export default async function ExecutiveReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });
  // ทุก query ในก้อนนี้ (รวมถึง repairAllTime/visitAllTime/stockReceives/stockIssuesAll/buyAssets/moves/
  // stockTx/depAssets ที่เดิมอยู่คนละ Promise.all ข้างล่าง) ไม่ได้ต้องใช้ผลจากกันเองเลย แต่เดิมถูกแยกยิง
  // เป็น 3 รอบ sequential (round-trip ต่อรอบ) ทั้งที่ยิงพร้อมกันได้หมดตั้งแต่ต้น — หน้านี้หนัก (all-time
  // aggregate หลายตาราง) การลดจาก 3 รอบเหลือรอบเดียวมีผลชัดเจนกับเวลาโหลดจริง
  const [
    assets, categories, issueByCat, stockIssues, repairAgg, repairCount, operator,
    repairAllTime, visitAllTime, stockReceiveAgg, stockIssueAggByGroup, customerItemRows, internalItemRows,
    buyAssets, moves, stockTx, depAssets,
  ] = await Promise.all([
    prisma.asset.findMany({ select: { purchasePrice: true, categoryId: true, dateAdded: true, status: true } }),
    prisma.assetCategory.findMany({ select: { id: true, nameTh: true, code: true } }),
    prisma.assetMovement.groupBy({ by: ["assetId"], where: { movementType: "assign", voidedAt: null }, _count: true }),
    prisma.stockTransaction.groupBy({ by: ["stockItemId"], where: { txnType: "issue" }, _sum: { quantity: true } }),
    prisma.repairTicket.aggregate({ where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: range.from, lte: range.to } }, _sum: { cost: true } }),
    prisma.repairTicket.count({ where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: range.from, lte: range.to } } }),
    getOperator(),
    prisma.repairTicket.aggregate({ where: { status: { not: "cancelled" }, deletedAt: null }, _sum: { cost: true } }),
    prisma.maintenanceVisit.aggregate({ where: { deletedAt: null, status: { not: "cancelled" } }, _sum: { totalCost: true } }),
    // เดิมดึงประวัติ "รับเข้าคลัง" ทั้งหมดตั้งแต่เริ่มระบบมา reduce เอง (ไม่มี take เลย) ทั้งที่หน้านี้
    // ใช้แค่ยอดรวม+จำนวนครั้ง — รวมที่ DB ด้วย raw SQL แถวเดียวแทน (unit_price ผูกกับ "ครั้งที่ซื้อ"
    // ไม่ใช่ join จาก stock_items ต่างจากฝั่ง issue ด้านล่าง)
    prisma.$queryRaw<{ total: number | null; cnt: bigint }[]>`
      SELECT SUM(quantity * unit_price) AS total, COUNT(*) AS cnt
      FROM stock_transactions WHERE txn_type::text = 'receive'
    `,
    // เดิมดึงประวัติ "เบิกออก" ทั้งหมดตั้งแต่เริ่มระบบมา filter/reduce แยก customer vs internal เองใน JS
    // (ไม่มี take) ยอดรวม/จำนวนย้ายไปคำนวณที่ DB แทน (join stock_items เอา unit_price "ปัจจุบัน" ตาม
    // ตรรกะเดิม — คนละอย่างกับ unit_price ที่ผูกกับ transaction ตอน receive)
    prisma.$queryRaw<{ grp: string; total: number | null; cnt: bigint }[]>`
      SELECT CASE WHEN st.issue_type::text = 'customer' THEN 'customer' ELSE 'internal' END AS grp,
             SUM(st.quantity * si.unit_price) AS total, COUNT(*) AS cnt
      FROM stock_transactions st LEFT JOIN stock_items si ON si.id = st.stock_item_id
      WHERE st.txn_type::text = 'issue'
      GROUP BY grp
    `,
    // รายการล่าสุดสำหรับ popup "มอบให้ลูกค้า/เบิกใช้ในองค์กร" — เอาแค่ 30 รายการล่าสุดต่อกลุ่ม (เท่าที่
    // popup โชว์จริง) แทนที่จะดึงประวัติทั้งหมดมา sort/slice เองใน JS
    prisma.stockTransaction.findMany({
      where: { txnType: "issue", issueType: "customer" },
      select: { quantity: true, txnDate: true, recipientOrg: true, stockItem: { select: { name: true, unit: true } } },
      orderBy: { txnDate: "desc" }, take: 30,
    }),
    // ⚠️ ห้ามใช้ issueType: { not: "customer" } เฉย ๆ — Prisma แปล not เป็น SQL ที่ตัดแถว NULL ทิ้ง
    // (คอมเมนต์เดียวกับที่เตือนไว้ใน stock/report/by-department/page.tsx)
    prisma.stockTransaction.findMany({
      where: { txnType: "issue", OR: [{ issueType: null }, { issueType: { not: "customer" } }] },
      select: {
        quantity: true, txnDate: true, recipientName: true,
        stockItem: { select: { name: true, unit: true } },
        employee: { select: { fullName: true } }, department: { select: { name: true } },
        createdAsset: { select: { assetId: true } },
      },
      orderBy: { txnDate: "desc" }, take: 30,
    }),
    prisma.asset.findMany({ where: { dateAdded: { gte: range.from, lte: range.to } }, select: { assetId: true, deviceName: true, brand: true, purchasePrice: true, dateAdded: true } }),
    prisma.assetMovement.findMany({ where: { movementType: { in: ["assign", "receive", "retire", "repair_out"] }, movementDate: { gte: range.from, lte: range.to }, voidedAt: null }, include: { asset: { select: { assetId: true, deviceName: true, brand: true } } } }),
    prisma.stockTransaction.findMany({ where: { txnType: { in: ["issue", "receive"] }, txnDate: { gte: range.from, lte: range.to } }, include: { stockItem: { select: { name: true, unit: true } } } }),
    prisma.asset.findMany({
      where: { purchasePrice: { not: null }, dateAdded: { not: null }, status: { in: ["active", "spare"] } },
      select: { assetId: true, deviceName: true, brand: true, purchasePrice: true, dateAdded: true, status: true, itemType: true, categoryId: true },
    }),
  ]);

  const catName = new Map(categories.map((c) => [c.id, c.nameTh]));
  const catCodeOf = new Map(categories.map((c) => [c.id, c.code]));
  const totalValue = assets.reduce((s, a) => s + (a.purchasePrice ? Number(a.purchasePrice) : 0), 0);

  // spend by category
  const byCat = new Map<string, number>();
  for (const a of assets) {
    if (!a.purchasePrice) continue;
    const name = catName.get(a.categoryId) ?? "อื่นๆ";
    byCat.set(name, (byCat.get(name) ?? 0) + Number(a.purchasePrice));
  }
  const spendByCategory = [...byCat.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

  // spend by purchase year (พ.ศ.)
  const byYear = new Map<string, number>();
  for (const a of assets) {
    if (!a.purchasePrice || !a.dateAdded) continue;
    const y = String(a.dateAdded.getFullYear() + 543);
    byYear.set(y, (byYear.get(y) ?? 0) + Number(a.purchasePrice));
  }
  const spendByYear = [...byYear.entries()].map(([name, value]) => ({ name: `พ.ศ. ${name}`, value })).sort((a, b) => a.name.localeCompare(b.name));

  // most-issued consumable stock items
  const topStockIds = stockIssues
    .map((s) => ({ id: s.stockItemId, qty: s._sum.quantity ?? 0 }))
    .sort((a, b) => b.qty - a.qty).slice(0, 8);
  // issue count by category (serialized assets)
  const assignByAsset = new Map(issueByCat.map((g) => [g.assetId, g._count as unknown as number]));
  // stockItems กับ assetCatOf ไม่ขึ้นต่อกันเลย (คนละตาราง) แต่ทั้งคู่ต้องรอผลจาก query ก้อนแรกก่อน
  // (topStockIds/assignByAsset) — ยิงคู่ขนานกันแทนรอทีละตัว
  const [stockItems, assetCatOf] = await Promise.all([
    topStockIds.length
      ? prisma.stockItem.findMany({ where: { id: { in: topStockIds.map((t) => t.id) } }, select: { id: true, name: true, unit: true } })
      : Promise.resolve([]),
    prisma.asset.findMany({ where: { id: { in: [...assignByAsset.keys()] } }, select: { id: true, categoryId: true } }),
  ]);
  const stockName = new Map(stockItems.map((s) => [s.id, s]));
  const topIssuedStock = topStockIds.map((t) => ({ name: stockName.get(t.id)?.name ?? `#${t.id}`, value: t.qty }));

  const issuesByCat = new Map<string, number>();
  for (const a of assetCatOf) {
    const n = assignByAsset.get(a.id) ?? 0;
    const name = catName.get(a.categoryId) ?? "อื่นๆ";
    issuesByCat.set(name, (issuesByCat.get(name) ?? 0) + n);
  }
  const topIssuedCategory = [...issuesByCat.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 8);

  const repairCost = repairAgg._sum.cost ? Number(repairAgg._sum.cost) : 0;

  // ── สรุปเงิน: แยก "จ่ายออกจริง" กับ "โยกย้ายภายใน" (คำถามที่ 12) — ตัวเลขนี้เป็น all-time เจตนา
  // เพราะเป็นภาพรวมสุขภาพการเงินสะสม ไม่ใช่ตัวเลขตามช่วงเวลาแบบการ์ดด้านบน อย่าเอาไปรวมกับ repairCost (range-scoped) ตรงๆ
  const repairCostAllTime = (repairAllTime._sum.cost ? Number(repairAllTime._sum.cost) : 0) + (visitAllTime._sum.totalCost ? Number(visitAllTime._sum.totalCost) : 0);
  // SUM/COUNT จาก raw SQL คืนเป็น Decimal/bigint ไม่ใช่ number ธรรมดา — แปลงตรงๆ ก่อนใช้ (ส่งลง
  // Client Component ไม่ได้ถ้าไม่แปลง เจอมาแล้วตอนแก้ /vendors/[id])
  const stockPurchaseTotal = Number(stockReceiveAgg[0]?.total ?? 0);
  const stockReceiveCount = stockReceiveAgg[0]?.cnt != null ? Number(stockReceiveAgg[0].cnt) : 0;
  const customerAgg = stockIssueAggByGroup.find((r) => r.grp === "customer");
  const internalAgg = stockIssueAggByGroup.find((r) => r.grp === "internal");
  const customerValueTotal = Number(customerAgg?.total ?? 0);
  const internalValueTotal = Number(internalAgg?.total ?? 0);
  const customerIssueCount = customerAgg?.cnt != null ? Number(customerAgg.cnt) : 0;
  const internalIssueCount = internalAgg?.cnt != null ? Number(internalAgg.cnt) : 0;
  const totalPaidOut = totalValue + stockPurchaseTotal + repairCostAllTime;

  const paidOutItems: StatItem[] = [
    { id: "assets", primary: "ซื้อทรัพย์สิน (Asset)", secondary: `${assets.length} ชิ้น`, meta: formatCurrency(totalValue) },
    { id: "stock", primary: "ซื้อของเข้าคลัง (Stock)", secondary: `${stockReceiveCount} ครั้งที่รับเข้า`, meta: formatCurrency(stockPurchaseTotal), href: "/stock" },
    { id: "repair", primary: "ค่าซ่อม / เคลม / บำรุงรักษา", secondary: "ทั้งหมด (ไม่รวมยกเลิก)", meta: formatCurrency(repairCostAllTime), href: "/repairs" },
  ];
  const internalItems: StatItem[] = internalItemRows.map((t, i): StatItem => ({
    id: i,
    primary: `${t.stockItem.name} ×${t.quantity} ${t.stockItem.unit}`,
    secondary: [t.employee?.fullName ?? t.recipientName, t.department?.name].filter(Boolean).join(" · ") || "ไม่ระบุผู้เบิก",
    meta: formatDate(t.txnDate),
    href: t.createdAsset ? `/assets/item/${t.createdAsset.assetId}` : undefined,
  }));
  const customerItems: StatItem[] = customerItemRows.map((t, i): StatItem => ({
    id: i,
    primary: `${t.stockItem.name} ×${t.quantity} ${t.stockItem.unit}`,
    secondary: t.recipientOrg ?? "ไม่ระบุลูกค้า",
    meta: formatDate(t.txnDate),
  }));

  // ── Time-based events (ซื้อเข้า/จ่ายออก/รับเข้า/เสีย) — buyAssets/moves/stockTx ยิงไปแล้วในก้อนแรกด้านบน ──
  const be = (d: Date) => d.getFullYear() + 543;
  const events: PeriodEvent[] = [
    ...buyAssets.map((a): PeriodEvent => ({ y: be(a.dateAdded!), m: a.dateAdded!.getMonth() + 1, kind: "buy", label: `${a.assetId} ${a.deviceName ?? a.brand ?? ""}`, value: a.purchasePrice ? Number(a.purchasePrice) : 0 })),
    ...moves.map((mv): PeriodEvent => ({
      y: be(mv.movementDate), m: mv.movementDate.getMonth() + 1,
      kind: mv.movementType === "assign" ? "issue" : mv.movementType === "receive" ? "receive" : "broken",
      label: `${mv.asset.assetId} ${mv.asset.deviceName ?? mv.asset.brand ?? ""}`, value: 0,
    })),
    ...stockTx.map((t): PeriodEvent => ({ y: be(t.txnDate), m: t.txnDate.getMonth() + 1, kind: t.txnType === "issue" ? "issue" : "receive", label: `${t.stockItem.name} ×${t.quantity} ${t.stockItem.unit}`, value: 0 })),
  ];
  const years = [...new Set(events.map((e) => e.y))].sort((a, b) => b - a);

  // ── Depreciation data — depAssets ยิงไปแล้วในก้อนแรกด้านบน ──
  const depRows: DepreciationRow[] = [];
  let totalNBV = 0;
  let refreshCount = 0;
  let warnCount = 0;

  const nbvByCategory = new Map<string, { count: number; nbv: number }>();

  for (const a of depAssets) {
    const price = Number(a.purchasePrice!);
    const date = a.dateAdded!;
    const catCode = catCodeOf.get(a.categoryId) ?? "";
    const usefulLife = getUsefulLife(catCode, a.itemType);
    const result = calcNBV(price, date, usefulLife);

    totalNBV += result.nbv;
    if (result.status === "refresh") refreshCount++;
    if (result.status === "warn") warnCount++;

    const catNameStr = catName.get(a.categoryId) ?? "อื่นๆ";
    const prev = nbvByCategory.get(catNameStr) ?? { count: 0, nbv: 0 };
    nbvByCategory.set(catNameStr, { count: prev.count + 1, nbv: prev.nbv + result.nbv });

    depRows.push({
      assetId: a.assetId,
      deviceName: a.deviceName,
      categoryName: catNameStr,
      brand: a.brand,
      purchasePrice: price,
      dateAdded: date,
      nbv: result.nbv,
      lifeRatio: result.lifeRatio,
      status: result.status,
    });
  }

  const byCategory = [...nbvByCategory.entries()]
    .map(([name, v]) => ({ name, count: v.count, nbv: v.nbv }))
    .sort((a, b) => b.nbv - a.nbv);

  const forecastInput = depAssets.map((a) => ({
    purchasePrice: Number(a.purchasePrice!),
    dateAdded: a.dateAdded!,
    categoryCode: catCodeOf.get(a.categoryId) ?? "",
    itemType: a.itemType,
  }));
  const forecast = forecastBudget(forecastInput, 3);
  const forecastChartData = forecast.map((f) => ({ year: f.year, cost: f.totalRefreshCost }));

  const excelRows = depRows.map((r) => ({
    "Asset ID": r.assetId, "อุปกรณ์": r.deviceName ?? r.brand ?? "", "หมวด": r.categoryName,
    "ราคาซื้อ": r.purchasePrice ?? "", "วันที่ได้มา": r.dateAdded ? new Date(r.dateAdded).toLocaleDateString("th-TH") : "",
    "มูลค่าคงเหลือ(NBV)": Math.round(r.nbv), "อายุใช้ไป(%)": Math.round(r.lifeRatio * 100), "สถานะ": r.status,
  }));

  const pdfCols = excelRows.length ? Object.keys(excelRows[0]) : [];
  // Asset ID / อุปกรณ์ / หมวด / ราคาซื้อ / วันที่ได้มา / มูลค่าคงเหลือ(NBV) / อายุใช้ไป(%) / สถานะ
  const pdfColFlex = [1, 2.2, 1.3, 1, 1.1, 1.3, 1, 0.9];
  const pdfSpec = {
    title: "รายงานสรุปผู้บริหาร · ค่าเสื่อมราคา",
    org: ORG,
    docSlug: "depreciation",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, dateStyle: "long", timeStyle: "short" }).format(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: [
      { label: "มูลค่าทรัพย์สินรวม", value: formatCurrency(totalValue) },
      { label: "มูลค่าคงเหลือ (NBV)", value: formatCurrency(totalNBV) },
      { label: "ค่าซ่อม/เคลมช่วงนี้", value: `${formatCurrency(repairCost)} (${repairCount})` },
      { label: "จำนวนทรัพย์สิน", value: `${assets.length} ชิ้น` },
    ],
    callouts: pendingShareInsight(warnCount + refreshCount, depAssets.length, { subject: "อุปกรณ์ที่ใกล้/เกินอายุใช้งาน ควรวางแผนเปลี่ยน" }),
    charts: [
      { type: "gauge" as const, heading: "มูลค่าคงเหลือ (NBV) เทียบมูลค่าซื้อ", value: totalValue > 0 ? Math.round((totalNBV / totalValue) * 100) : 0 },
      ...(byCategory.length ? [{ type: "donut" as const, heading: "จำนวนทรัพย์สินตามหมวด", items: byCategory.slice(0, 10).map((c) => ({ name: c.name, count: c.count })) }] : []),
    ],
    appendix: true,
    table: {
      heading: `รายการทรัพย์สิน (${excelRows.length})`,
      columns: pdfCols,
      colFlex: pdfColFlex,
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  };

  return (
    <div className="flex flex-col">
      <div className="no-print"><TopBar title="รายงานค่าเสื่อมราคา / ผู้บริหาร" subtitle="Depreciation & Budget Forecasting" /></div>
      <div className="flex-1 space-y-6 p-6">
        <BackLink href="/reports" label="กลับหน้าศูนย์รายงาน" className="no-print w-fit" />
        <ReportToolbar basePath="/reports/executive" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="depreciation-report" pdfSpec={pdfSpec} pdfName="depreciation-report" />
        <div className="screen-only space-y-8">

        {/* ── Executive summary ── */}
        <section className="space-y-4">
          <h2 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">
            สรุปภาพรวม
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={Wallet} label="มูลค่าทรัพย์สินรวม" value={formatCurrency(totalValue)} sub={`${assets.length} ชิ้น`} />
            {/* label เดิมเขียนว่า "สะสม" แต่ repairCost คิดตามช่วงเวลาที่เลือก (range-scoped) ไม่ใช่ตัวเลขสะสมทั้งหมด
                ดู comment บรรทัดที่คำนวณ repairCostAllTime ด้านบน — สองค่านี้ตั้งใจแยกกัน ห้ามเข้าใจผิดว่าเป็นตัวเดียวกัน */}
            <Stat icon={Wrench} label="ค่าซ่อม/เคลมช่วงนี้" value={formatCurrency(repairCost)} sub={`${repairCount} ใบงาน`} />
            <Stat icon={Package} label="หมวดที่เบิกมากสุด" value={topIssuedCategory[0]?.name ?? "-"} sub={topIssuedCategory[0] ? `${topIssuedCategory[0].value} ครั้ง` : ""} />
            <Stat icon={TrendingUp} label="ของสิ้นเปลืองเบิกมากสุด" value={topIssuedStock[0]?.name ?? "-"} sub={topIssuedStock[0] ? `${topIssuedStock[0].value} หน่วย` : ""} />
          </div>
        </section>

        {/* ── สรุปเงิน: จ่ายออกจริง vs โยกย้ายภายใน (ตัวเลข all-time — กันไม่ให้เอาไปบวกกับตัวเลขตามช่วงเวลาด้านบนแล้วเข้าใจผิด) ── */}
        <section className="space-y-4">
          <h2 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">
            สรุปเงิน — จ่ายออกจริง vs เคลื่อนย้ายภายใน (สะสมทั้งหมด)
          </h2>
          <p className="text-xs text-muted-foreground">
            แยกเพราะความหมายต่างกัน: เบิกให้พนักงานไม่ใช่รายจ่าย (ของยังเป็นของบริษัท) ส่วนเบิกให้ลูกค้าคือของที่ออกจากบริษัทถาวร — คลิกการ์ดเพื่อดูรายการ
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatDetailDialog title="เงินที่จ่ายออกไปจริง" items={paidOutItems} empty="ยังไม่มีรายจ่าย">
              <Stat icon={ShoppingCart} label="เงินที่จ่ายออกไปจริง" value={formatCurrency(totalPaidOut)} sub="ซื้อทรัพย์สิน + ซื้อเข้าคลัง + ค่าซ่อม" />
            </StatDetailDialog>
            <StatDetailDialog title="เบิกใช้ในองค์กร (ไม่ใช่รายจ่าย)" items={internalItems} empty="ยังไม่มีการเบิกใช้ภายใน" footerHref="/movements" footerLabel="ดูประวัติเบิก-จ่ายทั้งหมด →">
              <Stat icon={ArrowRightLeft} label="เบิกใช้ในองค์กร (ประมาณการ)" value={formatCurrency(internalValueTotal)} sub={`${internalIssueCount} รายการ · ของยังเป็นของบริษัท`} />
            </StatDetailDialog>
            <StatDetailDialog title="มอบให้ลูกค้าถาวร" items={customerItems} empty="ยังไม่มีการส่งมอบให้ลูกค้า">
              <Stat icon={Users2} label="มอบให้ลูกค้าถาวร (ประมาณการ)" value={formatCurrency(customerValueTotal)} sub={`${customerIssueCount} รายการ · ออกจากบริษัทแล้ว`} />
            </StatDetailDialog>
          </div>
        </section>

        {/* ── Depreciation summary ── */}
        <section className="space-y-4">
          <h2 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">
            ค่าเสื่อมราคา (Depreciation)
          </h2>
          <DepreciationSummary
            totalNBV={totalNBV}
            refreshCount={refreshCount}
            warnCount={warnCount}
            totalAssets={depAssets.length}
            byCategory={byCategory}
          />
        </section>

        {/* ── Budget forecast ── */}
        <section className="space-y-4">
          <h2 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">
            พยากรณ์งบประมาณจัดซื้อทดแทน
          </h2>
          <Card className="p-5">
            <p className="mb-1 font-manrope text-sm font-semibold text-foreground">
              งบประมาณทดแทนอุปกรณ์ที่หมดอายุ (3 ปีข้างหน้า)
            </p>
            <p className="mb-4 text-xs text-muted-foreground">
              คำนวณจากอุปกรณ์ที่จะครบอายุการใช้งานในแต่ละปี
            </p>
            <BudgetForecastChart data={forecastChartData} />
          </Card>
        </section>

        {/* ── Detailed asset table ── */}
        <section className="space-y-4">
          <h2 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">
            รายละเอียดค่าเสื่อมรายชิ้น
          </h2>
          <AssetDepreciationTable assets={depRows} />
        </section>

        {/* ── Spend charts ── */}
        <section className="space-y-4">
          <h2 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">
            ค่าใช้จ่ายและสถิติ
          </h2>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-3 font-manrope text-sm font-semibold">ค่าใช้จ่ายแยกตามหมวด</h3>
              <BarReport data={spendByCategory} colorful />
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 font-manrope text-sm font-semibold">ค่าใช้จ่ายแยกตามปีที่ซื้อ</h3>
              <BarReport data={spendByYear} />
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 font-manrope text-sm font-semibold">หมวดอุปกรณ์ที่เบิกมากที่สุด</h3>
              <BarReport data={topIssuedCategory} colorful />
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 font-manrope text-sm font-semibold">ของสิ้นเปลืองที่เบิกมากที่สุด</h3>
              {topIssuedStock.length ? <BarReport data={topIssuedStock} /> : <p className="py-8 text-center text-xs text-muted-foreground">ยังไม่มีการเบิกของสิ้นเปลือง</p>}
            </Card>
          </div>
        </section>

        {years.length > 0 && <PeriodReport events={events} years={years} />}
        </div>

        {/* ── เวอร์ชันพิมพ์ PDF (ตารางล้วน ไม่มีกราฟ) ── */}
        <div className="print-only print-root">
          <div className="mb-4 border-b-2 border-primary/50 pb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-manrope text-lg font-bold">รายงานสรุปผู้บริหาร · ค่าเสื่อมราคา</h1>
                <p className="text-sm text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b> · {range.label}</p>
                <p className="mt-0.5">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
              </div>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-4 gap-2 text-center text-xs">
            {[
              { l: "มูลค่าทรัพย์สินรวม", v: formatCurrency(totalValue) },
              { l: "มูลค่าคงเหลือ (NBV)", v: formatCurrency(totalNBV) },
              { l: "ค่าซ่อมช่วงนี้", v: `${formatCurrency(repairCost)} (${repairCount})` },
              { l: "ควรเปลี่ยน/เตือน", v: `${refreshCount} / ${warnCount}` },
            ].map((s) => (
              <div key={s.l} className="rounded-lg border border-border p-2">
                <p className="text-2xs text-muted-foreground">{s.l}</p>
                <p className="font-manrope text-sm font-bold">{s.v}</p>
              </div>
            ))}
          </div>

          <div className="mb-4 grid grid-cols-2 gap-4">
            <PrintTable title="มูลค่าคงเหลือแยกตามหมวด" head={["หมวด", "จำนวน", "NBV"]}
              rows={byCategory.map((c) => [c.name, String(c.count), formatCurrency(c.nbv)])} />
            <PrintTable title="พยากรณ์งบเปลี่ยนทดแทน (3 ปี)" head={["ปี", "งบประมาณ"]}
              rows={forecast.map((f) => [String(f.year), formatCurrency(f.totalRefreshCost)])} />
            <PrintTable title="มูลค่าซื้อแยกตามหมวด" head={["หมวด", "มูลค่า"]}
              rows={spendByCategory.map((s) => [s.name, formatCurrency(s.value)])} />
            <PrintTable title="มูลค่าซื้อแยกตามปี" head={["ปี", "มูลค่า"]}
              rows={spendByYear.map((s) => [s.name, formatCurrency(s.value)])} />
          </div>

          <h2 className="mb-2 text-sm font-semibold">ตารางค่าเสื่อมราคารายชิ้น ({depRows.length})</h2>
          <table className="w-full text-2xs">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1">Asset ID</th><th className="py-1">อุปกรณ์</th><th className="py-1">หมวด</th>
              <th className="py-1 text-right">ราคาซื้อ</th><th className="py-1 text-right">NBV</th><th className="py-1 text-right">อายุใช้ไป</th><th className="py-1">สถานะ</th>
            </tr></thead>
            <tbody>
              {depRows.map((r) => (
                <tr key={r.assetId} className="border-b border-border/50">
                  <td className="py-1 font-mono text-primary">{r.assetId}</td>
                  <td className="py-1">{r.deviceName ?? r.brand ?? "-"}</td>
                  <td className="py-1">{r.categoryName}</td>
                  <td className="py-1 text-right tabular-nums">{r.purchasePrice != null ? formatCurrency(r.purchasePrice) : "-"}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(r.nbv)}</td>
                  <td className="py-1 text-right tabular-nums">{Math.round(r.lifeRatio * 100)}%</td>
                  <td className="py-1">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function PrintTable({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold">{title}</h3>
      <table className="w-full text-2xs">
        <thead><tr className="border-b border-border text-left text-muted-foreground">{head.map((h, i) => <th key={i} className={`py-1 ${i > 0 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 ? <tr><td colSpan={head.length} className="py-2 text-center text-muted-foreground">-</td></tr>
            : rows.map((r, ri) => <tr key={ri} className="border-b border-border/50">{r.map((c, ci) => <td key={ci} className={`py-1 ${ci > 0 ? "text-right tabular-nums" : ""}`}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
