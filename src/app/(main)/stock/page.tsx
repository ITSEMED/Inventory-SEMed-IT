import Link from "next/link";
import { FileBarChart } from "lucide-react";
import { TopBar } from "@/components/layout/topbar";
import { prisma } from "@/lib/prisma";
import { StockTable, type StockRow } from "@/components/stock/stock-table";
import { StockDashboard, type StockStats, type StockIssueRow, type StockLists } from "@/components/stock/stock-dashboard";
import { formatCurrency, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function StockPage() {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [items, departments, categories, employees, sites, recentTxns, monthTxns, vendors, latestReceives] = await Promise.all([
    prisma.stockItem.findMany({
      where: { isActive: true },
      include: { category: { select: { nameTh: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
    prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    prisma.stockTransaction.findMany({
      where: { txnType: "issue" },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        stockItem: { select: { name: true, unit: true } },
        employee: { select: { fullName: true } },
        department: { select: { name: true } },
        createdAsset: { select: { assetId: true } },
      },
    }),
    prisma.stockTransaction.findMany({
      where: { txnType: "issue", createdAt: { gte: monthStart } },
      select: { issueType: true },
    }),
    prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    // ร้านที่ซื้อล่าสุดต่อรายการ — เอาแถว receive ล่าสุดของแต่ละ stockItemId (เรียง desc แล้วเก็บตัวแรกที่เจอฝั่ง JS)
    prisma.stockTransaction.findMany({
      where: { txnType: "receive", vendorId: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { stockItemId: true, vendor: { select: { name: true } } },
    }),
  ]);
  const latestVendorByItem = new Map<number, string>();
  for (const t of latestReceives) {
    if (!latestVendorByItem.has(t.stockItemId) && t.vendor) latestVendorByItem.set(t.stockItemId, t.vendor.name);
  }

  const rows: StockRow[] = items.map((i) => ({
    id: i.id,
    sku: i.sku,
    name: i.name,
    brand: i.brand,
    model: i.model,
    categoryName: i.category?.nameTh ?? null,
    unit: i.unit,
    onHand: i.onHand,
    reorderLevel: i.reorderLevel,
    location: i.location,
    unitPrice: i.unitPrice ? Number(i.unitPrice) : null,
    canConvertToAsset: i.canConvertToAsset,
    latestVendor: latestVendorByItem.get(i.id) ?? null,
  }));

  const lowCount = rows.filter((r) => r.onHand <= 0 || (r.reorderLevel > 0 && r.onHand <= r.reorderLevel)).length;
  const employeeOptions = employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  const inventoryValue = items.reduce((sum, i) => sum + i.onHand * (i.unitPrice ? Number(i.unitPrice) : 0), 0);
  const recentIssues: StockIssueRow[] = recentTxns.map((t) => ({
    id: t.id,
    itemName: t.stockItem?.name ?? "-",
    quantity: t.quantity,
    unit: t.stockItem?.unit ?? "",
    issueType: t.issueType,
    recipient: t.issueType === "customer" ? (t.recipientOrg ?? "-") : (t.employee?.fullName ?? t.recipientName ?? t.department?.name ?? "-"),
    createdAssetId: t.createdAsset?.assetId ?? null,
    txnDate: t.txnDate,
  }));
  const stats: StockStats = {
    totalItems: rows.length,
    lowCount,
    inventoryValue,
    monthIssueCount: monthTxns.length,
    monthCustomer: monthTxns.filter((t) => t.issueType === "customer").length,
    monthInternal: monthTxns.filter((t) => t.issueType !== "customer").length,
    recentIssues,
  };

  // รายการเบื้องหลังตัวเลข (คลิกการ์ด → popup)
  const itemToStat = (r: StockRow) => ({
    id: r.id, href: `/stock/${r.id}`,
    primary: r.name,
    secondary: [r.categoryName, r.brand].filter(Boolean).join(" · ") || null,
    meta: `${r.onHand} ${r.unit}`,
  });
  const stockLists: StockLists = {
    all: rows.map(itemToStat),
    low: rows.filter((r) => r.onHand <= 0 || (r.reorderLevel > 0 && r.onHand <= r.reorderLevel))
      .map((r) => ({ ...itemToStat(r), badge: r.onHand <= 0 ? "หมด" : "ใกล้หมด" })),
    value: [...rows].map((r) => ({ r, v: r.onHand * (r.unitPrice ?? 0) }))
      .sort((a, b) => b.v - a.v)
      .map(({ r, v }) => ({ ...itemToStat(r), meta: formatCurrency(v) })),
    issues: recentIssues.map((t) => ({
      id: t.id,
      primary: `${t.itemName} −${t.quantity} ${t.unit}`,
      secondary: `${t.issueType === "customer" ? "ให้ลูกค้า" : "ใช้ในองค์กร"} · ${t.recipient}${t.createdAssetId ? ` → ${t.createdAssetId}` : ""}`,
      meta: formatDate(t.txnDate),
      href: t.createdAssetId ? `/assets/item/${t.createdAssetId}` : undefined,
    })),
  };

  return (
    <div className="flex flex-col">
      <TopBar
        title="คลังอุปกรณ์สิ้นเปลือง"
        subtitle={`${rows.length} รายการ${lowCount > 0 ? ` · ${lowCount} รายการใกล้หมด/หมด` : ""}`}
      />
      <div className="flex-1 p-6">
        <div className="mb-4 flex justify-end">
          <Link href="/stock/report" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
            <FileBarChart className="h-3.5 w-3.5" /> รายงาน PDF
          </Link>
        </div>
        <StockDashboard stats={stats} lists={stockLists} />
        <StockTable data={rows} departments={departments} categories={categories} employees={employeeOptions} sites={sites} vendorNames={vendors.map((v) => v.name)} />
      </div>
    </div>
  );
}
