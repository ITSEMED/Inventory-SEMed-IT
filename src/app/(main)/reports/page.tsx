import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { BarReport } from "@/components/reports/report-charts";
import { PeriodReport, type PeriodEvent } from "@/components/reports/period-report";
import { formatCurrency } from "@/lib/utils";
import { Wallet, Package, Wrench, TrendingUp } from "lucide-react";

export const dynamic = "force-dynamic";

function Stat({ icon: Icon, label, value, sub }: { icon: typeof Wallet; label: string; value: string; sub?: string }) {
  return (
    <Card className="surface-interactive p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">{value}</p>
          {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

export default async function ReportsPage() {
  const [assets, categories, issueByCat, stockIssues, repairAgg, repairCount] = await Promise.all([
    prisma.asset.findMany({ select: { purchasePrice: true, categoryId: true, dateAdded: true, status: true } }),
    prisma.assetCategory.findMany({ select: { id: true, nameTh: true } }),
    prisma.assetMovement.groupBy({ by: ["assetId"], where: { movementType: "assign" }, _count: true }),
    prisma.stockTransaction.groupBy({ by: ["stockItemId"], where: { txnType: "issue" }, _sum: { quantity: true } }),
    prisma.repairTicket.aggregate({ _sum: { cost: true } }),
    prisma.repairTicket.count(),
  ]);

  const catName = new Map(categories.map((c) => [c.id, c.nameTh]));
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
  const stockItems = topStockIds.length
    ? await prisma.stockItem.findMany({ where: { id: { in: topStockIds.map((t) => t.id) } }, select: { id: true, name: true, unit: true } })
    : [];
  const stockName = new Map(stockItems.map((s) => [s.id, s]));
  const topIssuedStock = topStockIds.map((t) => ({ name: stockName.get(t.id)?.name ?? `#${t.id}`, value: t.qty }));

  // issue count by category (serialized assets)
  const assignByAsset = new Map(issueByCat.map((g) => [g.assetId, g._count as unknown as number]));
  const assetCatOf = await prisma.asset.findMany({ where: { id: { in: [...assignByAsset.keys()] } }, select: { id: true, categoryId: true } });
  const issuesByCat = new Map<string, number>();
  for (const a of assetCatOf) {
    const n = assignByAsset.get(a.id) ?? 0;
    const name = catName.get(a.categoryId) ?? "อื่นๆ";
    issuesByCat.set(name, (issuesByCat.get(name) ?? 0) + n);
  }
  const topIssuedCategory = [...issuesByCat.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 8);

  const repairCost = repairAgg._sum.cost ? Number(repairAgg._sum.cost) : 0;

  // ── Time-based events (ซื้อเข้า/จ่ายออก/รับเข้า/เสีย) ──
  const [buyAssets, moves, stockTx] = await Promise.all([
    prisma.asset.findMany({ where: { dateAdded: { not: null } }, select: { assetId: true, deviceName: true, brand: true, purchasePrice: true, dateAdded: true } }),
    prisma.assetMovement.findMany({ where: { movementType: { in: ["assign", "receive", "retire", "repair_out"] } }, include: { asset: { select: { assetId: true, deviceName: true, brand: true } } } }),
    prisma.stockTransaction.findMany({ where: { txnType: { in: ["issue", "receive"] } }, include: { stockItem: { select: { name: true, unit: true } } } }),
  ]);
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

  return (
    <div className="flex flex-col">
      <TopBar title="รายงานผู้บริหาร" subtitle="สรุปค่าใช้จ่ายและสถิติการใช้อุปกรณ์" />
      <div className="flex-1 space-y-6 p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat icon={Wallet} label="มูลค่าทรัพย์สินรวม" value={formatCurrency(totalValue)} sub={`${assets.length} ชิ้น`} />
          <Stat icon={Wrench} label="ค่าซ่อม/เคลมสะสม" value={formatCurrency(repairCost)} sub={`${repairCount} ใบงาน`} />
          <Stat icon={Package} label="หมวดที่เบิกมากสุด" value={topIssuedCategory[0]?.name ?? "-"} sub={topIssuedCategory[0] ? `${topIssuedCategory[0].value} ครั้ง` : ""} />
          <Stat icon={TrendingUp} label="ของสิ้นเปลืองเบิกมากสุด" value={topIssuedStock[0]?.name ?? "-"} sub={topIssuedStock[0] ? `${topIssuedStock[0].value} หน่วย` : ""} />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold">ค่าใช้จ่ายแยกตามหมวด</h2>
            <BarReport data={spendByCategory} colorful />
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold">ค่าใช้จ่ายแยกตามปีที่ซื้อ</h2>
            <BarReport data={spendByYear} />
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold">หมวดอุปกรณ์ที่เบิกมากที่สุด</h2>
            <BarReport data={topIssuedCategory} colorful />
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-manrope text-sm font-semibold">ของสิ้นเปลืองที่เบิกมากที่สุด</h2>
            {topIssuedStock.length ? <BarReport data={topIssuedStock} /> : <p className="py-8 text-center text-xs text-muted-foreground">ยังไม่มีการเบิกของสิ้นเปลือง</p>}
          </Card>
        </div>

        {years.length > 0 && <PeriodReport events={events} years={years} />}
      </div>
    </div>
  );
}
