import { TopBar } from "@/components/layout/topbar";
import { prisma } from "@/lib/prisma";
import { StockTable, type StockRow } from "@/components/stock/stock-table";

export const dynamic = "force-dynamic";

export default async function StockPage() {
  const [items, departments, categories] = await Promise.all([
    prisma.stockItem.findMany({
      where: { isActive: true },
      include: { category: { select: { nameTh: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
  ]);

  const rows: StockRow[] = items.map((i) => ({
    id: i.id,
    sku: i.sku,
    name: i.name,
    categoryName: i.category?.nameTh ?? null,
    unit: i.unit,
    onHand: i.onHand,
    reorderLevel: i.reorderLevel,
    location: i.location,
    unitPrice: i.unitPrice ? Number(i.unitPrice) : null,
  }));

  const lowCount = rows.filter((r) => r.onHand <= 0 || (r.reorderLevel > 0 && r.onHand <= r.reorderLevel)).length;

  return (
    <div className="flex flex-col">
      <TopBar
        title="คลังอุปกรณ์สิ้นเปลือง"
        subtitle={`${rows.length} รายการ${lowCount > 0 ? ` · ${lowCount} รายการใกล้หมด/หมด` : ""}`}
      />
      <div className="flex-1 p-6">
        <StockTable data={rows} departments={departments} categories={categories} />
      </div>
    </div>
  );
}
