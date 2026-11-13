import { pdfCellText } from "@/lib/export/pdf-cell";
import type { CSSProperties } from "react";
import { prisma } from "@/lib/prisma";
import { ReportPage } from "@/components/reports/nx-report-page";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { NxBars, NxCols } from "@/components/reports/nx-executive-charts";
import { CHART_TONE, seriesSlots } from "@/lib/chart-colors";
import { NxStatDialogTile } from "@/components/reports/nx-executive-stat-dialog";
import { PeriodReport, type PeriodEvent } from "@/components/reports/period-report";
import { DepreciationSummary } from "@/components/reports/depreciation-summary";
import { AssetDepreciationTable, DepreciationFilterProvider, type DepreciationRow } from "@/components/reports/asset-depreciation-table";
import { formatCurrency, formatDate, TH_TIME_ZONE } from "@/lib/utils";
import { calcNBV, getUsefulLife, forecastBudget } from "@/lib/utils/depreciation";
import { loadUsefulLifeConfig } from "@/lib/lifecycle/candidates";
import { resolveRange, PERIOD_LABEL, thaiParts } from "@/lib/report-range";
import { previousRange, compareDelta } from "@/lib/report-compare";
import type { StatItem } from "@/components/dashboard/stat-detail-dialog";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";
import "@/components/reports/nx-report-executive.css";

export const dynamic = "force-dynamic";

/**
 * หน้าจอธีม nx (ตัวย่อ nxex- · components/reports/nx-report-executive.css) — โครง <ReportPage> + แถบช่วงเวลา/ส่งออก <NxReportToolbar>
 * รอบเข้าธีมเปลี่ยนเฉพาะหน้าตา: query, ตัวเลข, เอกสาร PDF/Excel และบล็อกพิมพ์ (.print-only) คงเดิมทุกอย่าง
 */
/** `text` = ค่าเป็นชื่อ (ไม่ใช่ตัวเลข) — ตัวเล็กลงและตัดที่ 2 บรรทัด ชื่อเต็มอยู่ใน title */
function Tile({ label, value, sub, text }: { label: string; value: string; sub?: string; text?: boolean }) {
  return (
    <section className="nx-card nx-still nxdm-tile">
      <h3>{label}</h3>
      <strong className={text ? "md txt" : "md"} title={text ? value : undefined}>{value}</strong>
      {sub && <small>{sub}</small>}
    </section>
  );
}

export default async function ExecutiveReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });
  // งวดก่อนที่ยาวเท่ากัน — การ์ดตัวเลขในหน้าสรุป PDF บอกดีขึ้น/แย่ลง (แบบ: docs/mockups/report-pdf-exec-full.html)
  const prev = previousRange(range);
  // ทุก query ในก้อนนี้ (รวมถึง repairAllTime/visitAllTime/stockReceives/stockIssuesAll/buyAssets/moves/
  // stockTx/depAssets ที่เดิมอยู่คนละ Promise.all ข้างล่าง) ไม่ได้ต้องใช้ผลจากกันเองเลย แต่เดิมถูกแยกยิง
  // เป็น 3 รอบ sequential (round-trip ต่อรอบ) ทั้งที่ยิงพร้อมกันได้หมดตั้งแต่ต้น — หน้านี้หนัก (all-time
  // aggregate หลายตาราง) การลดจาก 3 รอบเหลือรอบเดียวมีผลชัดเจนกับเวลาโหลดจริง
  const [
    assets, categories, issueByCat, stockIssues, repairAgg, repairCount, operator,
    repairAllTime, visitAllTime, stockReceiveAgg, stockIssueAggByGroup, customerItemRows, internalItemRows,
    buyAssets, moves, stockTx, depAssets,
    repairPrevAgg, repairPrevCount, repairInRange,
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
    // ค่าซ่อมงวดก่อน (ช่วงยาวเท่ากัน) และใบซ่อมของงวดนี้รายใบสำหรับกราฟรายเดือนใน PDF
    prisma.repairTicket.aggregate({ where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: prev.from, lte: prev.to } }, _sum: { cost: true } }),
    prisma.repairTicket.count({ where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: prev.from, lte: prev.to } } }),
    prisma.repairTicket.findMany({ where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: range.from, lte: range.to } }, select: { createdAt: true, cost: true } }),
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
  const usefulLifeCfg = await loadUsefulLifeConfig();

  for (const a of depAssets) {
    const price = Number(a.purchasePrice!);
    const date = a.dateAdded!;
    const catCode = catCodeOf.get(a.categoryId) ?? "";
    const usefulLife = getUsefulLife(catCode, usefulLifeCfg);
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

  // ── ค่าของงวดก่อน (ณ สิ้นงวดก่อน) ด้วยสูตรเดียวกัน — ทรัพย์สินที่ได้มาหลังสิ้นงวดก่อนไม่นับ ──
  const prevT = prev.to.getTime();
  let nbvPrev = 0, eolPrev = 0;
  for (const a of depAssets) {
    if (a.dateAdded!.getTime() > prevT) continue;
    const r = calcNBV(Number(a.purchasePrice!), a.dateAdded!, getUsefulLife(catCodeOf.get(a.categoryId) ?? "", usefulLifeCfg), prevT);
    nbvPrev += r.nbv;
    if (r.status !== "ok") eolPrev++;
  }
  const valuePrev = assets.reduce((s, a) => s + (a.purchasePrice && (!a.dateAdded || a.dateAdded.getTime() <= prevT) ? Number(a.purchasePrice) : 0), 0);
  const countPrev = assets.filter((a) => !a.dateAdded || a.dateAdded.getTime() <= prevT).length;
  const repairCostPrev = repairPrevAgg._sum.cost ? Number(repairPrevAgg._sum.cost) : 0;
  // ค่าซ่อมรายเดือนของงวดนี้ (เดือนตามปฏิทินไทย เรียงตามเวลา)
  const repairByMonth = new Map<string, { t: number; cost: number }>();
  for (const t of repairInRange) {
    const p = thaiParts(t.createdAt);
    const key = `${["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."][p.m]} ${String(p.y + 543).slice(2)}`;
    const cur = repairByMonth.get(key) ?? { t: p.y * 12 + p.m, cost: 0 };
    cur.cost += t.cost ? Number(t.cost) : 0;
    repairByMonth.set(key, cur);
  }
  const repairMonthly = [...repairByMonth.entries()].sort((a, b) => a[1].t - b[1].t).map(([name, v]) => ({ name, count: Math.round(v.cost) }));

  const byCategory = [...nbvByCategory.entries()]
    .map(([name, v]) => ({ name, count: v.count, nbv: v.nbv }))
    .sort((a, b) => b.nbv - a.nbv);

  const forecastInput = depAssets.map((a) => ({
    purchasePrice: Number(a.purchasePrice!),
    dateAdded: a.dateAdded!,
    categoryCode: catCodeOf.get(a.categoryId) ?? "",
  }));
  const forecast = forecastBudget(forecastInput, usefulLifeCfg, 3);
  const forecastChartData = forecast.map((f) => ({ year: f.year, cost: f.totalRefreshCost }));

  // สถานะเป็นคำไทย — เดิมพิมพ์ค่าดิบ ok/warn/refresh ลง PDF/Excel (ตรวจ 2569-10-18)
  const STATUS_TH: Record<string, string> = { ok: "ใช้งานได้", warn: "ใกล้หมดอายุ", refresh: "ควรเปลี่ยน" };
  const excelRows = [...depRows].sort((a, b) => b.lifeRatio - a.lifeRatio).map((r) => ({
    "Asset ID": r.assetId, "อุปกรณ์": r.deviceName ?? r.brand ?? "", "หมวด": r.categoryName,
    "ราคาซื้อ": r.purchasePrice ?? "", "วันที่ได้มา": r.dateAdded ? new Date(r.dateAdded).toLocaleDateString("th-TH", { timeZone: TH_TIME_ZONE }) : "",
    "มูลค่าคงเหลือ(NBV)": Math.round(r.nbv), "อายุใช้ไป(%)": Math.round(r.lifeRatio * 100), "สถานะ": STATUS_TH[r.status] ?? r.status,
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
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label} · เทียบกับ${prev.word} (${prev.label})`,
    logo: true,
    kpis: [
      { label: "มูลค่าทรัพย์สินรวม", value: formatCurrency(totalValue), ...compareDelta(totalValue, valuePrev, { word: prev.word, format: (n) => formatCurrency(n) }) },
      { label: "มูลค่าคงเหลือ (NBV)", value: formatCurrency(totalNBV), delta: `${totalValue > 0 ? Math.round((totalNBV / totalValue) * 100) : 0}% ของราคาซื้อ · คิดจาก ${depAssets.length} ชิ้น` },
      { label: "ค่าซ่อม/เคลมช่วงนี้", value: `${formatCurrency(repairCost)} (${repairCount})`, ...compareDelta(repairCost, repairPrevCount ? repairCostPrev : null, { word: prev.word, format: (n) => formatCurrency(n), higherIsGood: false }) },
      { label: "จำนวนทรัพย์สิน", value: `${assets.length} ชิ้น`, ...compareDelta(assets.length, countPrev, { word: prev.word, format: (n) => `${n} ชิ้น` }) },
    ],
    callouts: [
      // ราคาซื้อ/วันที่ได้มาไม่ครบ = มูลค่าคงเหลือคิดจากชุดย่อย ผู้บริหารต้องรู้ก่อนใช้ตัวเลขวางงบ (ข้อมูลจริง 2569-10-18: 111 จาก 935)
      ...(depAssets.length < assets.length ? [{ tone: (depAssets.length / Math.max(1, assets.length) < 0.5 ? "warn" : "ok") as "warn" | "ok", text: `มีราคาซื้อและวันที่ได้มาครบเพียง ${depAssets.length} จาก ${assets.length} ชิ้น (${Math.round((depAssets.length / Math.max(1, assets.length)) * 100)}%) — มูลค่าคงเหลือและอายุใช้งานคิดจากชุดนี้เท่านั้น ควรเติมราคาให้ครบก่อนใช้วางงบ` }] : []),
      ...(warnCount + refreshCount > 0 ? [{ tone: "warn" as const, text: `อุปกรณ์ที่ใกล้หรือเกินอายุใช้งาน ${warnCount + refreshCount} ชิ้น${refreshCount ? ` (ควรเปลี่ยนแล้ว ${refreshCount} ชิ้น)` : ""} · ณ สิ้น${prev.word} ${eolPrev} ชิ้น` }] : []),
    ],
    charts: [
      ...(repairMonthly.length ? [{ type: "column" as const, heading: "ค่าซ่อม/เคลมรายเดือน (บาท)", items: repairMonthly }] : []),
      ...(byCategory.length ? [{ type: "donut" as const, heading: "จำนวนทรัพย์สินตามหมวด", items: byCategory.slice(0, 10).map((c) => ({ name: c.name, count: c.count })) }] : []),
    ],
    signoff: true,
    signDate: formatDate(new Date()),
    appendix: true,
    appendixHeading: `ภาคผนวก — รายการทรัพย์สินที่มีราคาซื้อ (${excelRows.length}) · เรียงจากใช้อายุไปมากที่สุด`,
    table: {
      heading: `รายการทรัพย์สิน (${excelRows.length}) · NBV คิด ณ ${formatDate(new Date())} · มูลค่าคงเหลือ ณ สิ้น${prev.word} ${formatCurrency(nbvPrev)}`,
      columns: pdfCols,
      colFlex: pdfColFlex,
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  };

  const periodLabel = PERIOD_LABEL[range.period] ?? "กำหนดเอง";

  // หมวดเดียวกันได้สีเดียวกันทุกกราฟในหน้า (NBV · ค่าใช้จ่าย · การเบิก)
  const catSlots = seriesSlots([...byCategory.map((c) => c.name), ...spendByCategory.map((c) => c.name), ...topIssuedCategory.map((c) => c.name)]);

  return (
    <ReportPage
      className="nxex"
      title="รายงานค่าเสื่อมราคา / ผู้บริหาร"
      subtitle="Depreciation & Budget Forecasting"
      sub={`ช่วงเวลา: ${periodLabel} · ${range.label} · ทรัพย์สิน ${assets.length.toLocaleString("th-TH")} ชิ้น`}
    >
      <NxReportToolbar basePath="/reports/executive" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="depreciation-report" pdfSpec={pdfSpec} pdfName="depreciation-report" pdfCtrlP />

      <div className="screen-only nxex-screen">
        {/* ── Executive summary ── */}
        <div className="nxdm-sec">
          <h2>สรุปภาพรวม</h2>
          <div className="nxdm-tiles n4" style={{ "--n": 4 } as CSSProperties}>
            <Tile label="มูลค่าทรัพย์สินรวม" value={formatCurrency(totalValue)} sub={`${assets.length.toLocaleString("th-TH")} ชิ้น`} />
            {/* label เดิมเขียนว่า "สะสม" แต่ repairCost คิดตามช่วงเวลาที่เลือก (range-scoped) ไม่ใช่ตัวเลขสะสมทั้งหมด
                ดู comment บรรทัดที่คำนวณ repairCostAllTime ด้านบน — สองค่านี้ตั้งใจแยกกัน ห้ามเข้าใจผิดว่าเป็นตัวเดียวกัน */}
            <Tile label="ค่าซ่อม/เคลมช่วงนี้" value={formatCurrency(repairCost)} sub={`${repairCount.toLocaleString("th-TH")} ใบงาน`} />
            <Tile text label="หมวดที่เบิกมากสุด" value={topIssuedCategory[0]?.name ?? "-"} sub={topIssuedCategory[0] ? `${topIssuedCategory[0].value.toLocaleString("th-TH")} ครั้ง` : ""} />
            <Tile text label="ของสิ้นเปลืองเบิกมากสุด" value={topIssuedStock[0]?.name ?? "-"} sub={topIssuedStock[0] ? `${topIssuedStock[0].value.toLocaleString("th-TH")} หน่วย` : ""} />
          </div>
        </div>

        {/* ── สรุปเงิน: จ่ายออกจริง vs โยกย้ายภายใน (ตัวเลข all-time — กันไม่ให้เอาไปบวกกับตัวเลขตามช่วงเวลาด้านบนแล้วเข้าใจผิด) ── */}
        <div className="nxdm-sec">
          <h2>สรุปเงิน — จ่ายออกจริง vs เคลื่อนย้ายภายใน (สะสมทั้งหมด)</h2>
          <p className="nxdm-note">
            แยกเพราะความหมายต่างกัน: เบิกให้พนักงานไม่ใช่รายจ่าย (ของยังเป็นของบริษัท) ส่วนเบิกให้ลูกค้าคือของที่ออกจากบริษัทถาวร — คลิกการ์ดเพื่อดูรายการ
          </p>
          <div className="nxdm-tiles">
            <NxStatDialogTile title="เงินที่จ่ายออกไปจริง" items={paidOutItems} empty="ยังไม่มีรายจ่าย"
              label="เงินที่จ่ายออกไปจริง" value={formatCurrency(totalPaidOut)} sub="ซื้อทรัพย์สิน + ซื้อเข้าคลัง + ค่าซ่อม" />
            <NxStatDialogTile title="เบิกใช้ในองค์กร (ไม่ใช่รายจ่าย)" items={internalItems} empty="ยังไม่มีการเบิกใช้ภายใน" footerHref="/movements" footerLabel="ดูประวัติเบิก-จ่ายทั้งหมด →"
              label="เบิกใช้ในองค์กร (ประมาณการ)" value={formatCurrency(internalValueTotal)} sub={`${internalIssueCount.toLocaleString("th-TH")} รายการ · ของยังเป็นของบริษัท`} />
            <NxStatDialogTile title="มอบให้ลูกค้าถาวร" items={customerItems} empty="ยังไม่มีการส่งมอบให้ลูกค้า"
              label="มอบให้ลูกค้าถาวร (ประมาณการ)" value={formatCurrency(customerValueTotal)} sub={`${customerIssueCount.toLocaleString("th-TH")} รายการ · ออกจากบริษัทแล้ว`} />
          </div>
        </div>

        {/* การ์ดสรุปค่าเสื่อม ("ต้องเปลี่ยน" / "เตือน") กับตารางรายชิ้นใช้ตัวกรองสถานะร่วมกัน */}
        <DepreciationFilterProvider>
          <div className="nxex-screen">
            {/* ── Depreciation summary ── */}
            <div className="nxdm-sec">
              <h2>ค่าเสื่อมราคา (Depreciation)</h2>
              <DepreciationSummary
                totalNBV={totalNBV}
                refreshCount={refreshCount}
                warnCount={warnCount}
                totalAssets={depAssets.length}
                byCategory={byCategory}
                slots={catSlots}
              />
            </div>

            {/* ── Budget forecast ── */}
            <div className="nxdm-sec">
              <h2>พยากรณ์งบประมาณจัดซื้อทดแทน</h2>
              <section className="nx-card nx-still nxex-c">
                <h3>
                  งบประมาณทดแทนอุปกรณ์ที่หมดอายุ (3 ปีข้างหน้า)
                  <small>คำนวณจากอุปกรณ์ที่จะครบอายุการใช้งานในแต่ละปี</small>
                </h3>
                {forecastChartData.length
                  ? <NxCols tone={CHART_TONE.forecast} data={forecastChartData.map((f) => ({ name: `พ.ศ. ${f.year + 543}`, value: f.cost }))} />
                  : <div className="nxdm-empty">ไม่มีข้อมูลพยากรณ์งบประมาณ</div>}
              </section>
            </div>

            {/* ── Detailed asset table ── */}
            <div className="nxdm-sec">
              <h2>รายละเอียดค่าเสื่อมรายชิ้น</h2>
              <AssetDepreciationTable assets={depRows} />
            </div>
          </div>
        </DepreciationFilterProvider>

        {/* ── Spend charts ── */}
        <div className="nxdm-sec">
          <h2>ค่าใช้จ่ายและสถิติ</h2>
          <div className="nxdm-two">
            <section className="nx-card nx-still nxex-c">
              <h3>ค่าใช้จ่ายแยกตามหมวด</h3>
              {spendByCategory.length ? <NxBars data={spendByCategory} money slots={catSlots} /> : <div className="nxdm-empty">ยังไม่มีข้อมูลราคาซื้อ</div>}
            </section>
            <section className="nx-card nx-still nxex-c">
              <h3>ค่าใช้จ่ายแยกตามปีที่ซื้อ</h3>
              {spendByYear.length ? <NxBars data={spendByYear} money tone={CHART_TONE.actual} /> : <div className="nxdm-empty">ยังไม่มีข้อมูลราคาซื้อ</div>}
            </section>
            <section className="nx-card nx-still nxex-c">
              <h3>หมวดอุปกรณ์ที่เบิกมากที่สุด</h3>
              {topIssuedCategory.length ? <NxBars data={topIssuedCategory} slots={catSlots} /> : <div className="nxdm-empty">ยังไม่มีการเบิกอุปกรณ์</div>}
            </section>
            <section className="nx-card nx-still nxex-c">
              <h3>ของสิ้นเปลืองที่เบิกมากที่สุด</h3>
              {topIssuedStock.length ? <NxBars data={topIssuedStock} slots={seriesSlots(topIssuedStock.map((s) => s.name))} /> : <div className="nxdm-empty">ยังไม่มีการเบิกของสิ้นเปลือง</div>}
            </section>
          </div>
        </div>

        {years.length > 0 && <PeriodReport events={events} years={years} />}
      </div>

    </ReportPage>
  );
}
