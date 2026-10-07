import Link from "next/link";
import { unstable_cache } from "next/cache";
import { FileBarChart, Building2 } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { prisma } from "@/lib/prisma";
import { type StockRow } from "@/components/stock/stock-table";
import { StockDashboard, type StockStats, type StockIssueRow, type StockLists } from "@/components/stock/stock-dashboard";
import { StockScanButton } from "@/components/stock/stock-scan-button";
import { type RestockItem } from "@/components/stock/restock-banner";
import { formatCurrency, formatDate, todayISOInThailand } from "@/lib/utils";
import { getStockBrands, getStockUnits, getStockLocations, getStockVariantLabels } from "@/lib/lookups";
import { buildReorderRows } from "@/lib/stock-reorder";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

export const dynamic = "force-dynamic";

/** หน่วยนับที่ควรมีให้เลือกเสมอ แม้ยังไม่เคยมีใครกรอกไว้จริงในระบบ — ผสานกับของจริงจาก DB */
const UNIT_PRESETS = ["ชิ้น", "กล่อง", "ม้วน", "แพ็ค", "ชุด", "ขวด", "หัว", "เมตร", "คู่"];

// ครอบ query หนัก 9 ตัวที่ไม่ผูกกับผู้ใช้คนใดคนหนึ่ง (ทุกคนเห็นข้อมูลชุดเดียวกัน) — ไม่รวม
// getStockBrands/Units/Locations/VariantLabels ที่ cache แยกชั้นของตัวเองอยู่แล้ว (มี tag เฉพาะใน
// LOOKUP_TAGS) เพราะถ้าห่อซ้อนกัน invalidate ของชั้นในจะไม่ทะลุถึงชั้นนอกจนกว่า TTL ของชั้นนอกจะหมดอายุ
// revalidate สั้น (60 วิ) + updateTag(PAGE_CACHE_TAGS.stock) ที่ทุกจุดเขียนสต็อกใน actions/stock.ts —
// กันตัวเลขคงคลังค้างนานเกินไปหลังมีคนเบิก/รับของ
const getCachedStockData = unstable_cache(
  async () => {
    // ต้นเดือนตามเวลาไทย (เทียบกับ createdAt ซึ่งเป็นเวลาจริง) — Vercel เป็น UTC ถ้าใช้เที่ยงคืนของเครื่องจะเหลื่อมไป 7 ชั่วโมง
    const monthStart = new Date(`${todayISOInThailand().slice(0, 7)}-01T00:00:00+07:00`);

    const [items, departments, categories, employees, sites, issueTxns, monthTxns, vendors, latestReceives, pendingItems] = await Promise.all([
      prisma.stockItem.findMany({
        where: { isActive: true },
        include: { category: { select: { nameTh: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.department.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
      prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
      prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
      // ดึงชุดเดียว 100 รายการ — แท็บ "ประวัติเบิกจ่าย" ใช้ทั้งชุด ส่วนการ์ด "การเบิกจ่ายล่าสุด" ตัดเอา 10 แรก
      // (ประวัติเต็มระบบอยู่ที่ /movements ซึ่งมี pagination อยู่แล้ว ไม่ต้องทำซ้ำที่นี่)
      prisma.stockTransaction.findMany({
        where: { txnType: "issue" },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          stockItem: { select: { name: true, unit: true } },
          employee: { select: { fullName: true } },
          department: { select: { name: true } },
          createdAsset: { select: { assetId: true } },
        },
      }),
      prisma.stockTransaction.findMany({
        where: { txnType: "issue", createdAt: { gte: monthStart } },
        select: { issueType: true, quantity: true, stockItem: { select: { name: true, unit: true } } },
      }),
      prisma.vendor.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
      // ร้านที่ซื้อล่าสุดต่อรายการ — ให้ DB คัดแถว receive ล่าสุดของแต่ละ stockItemId มาให้เลย (distinct
      // + orderBy = "1 แถวต่อกลุ่ม แถวล่าสุดตาม orderBy") เดิมดึง "ทุกแถว receive ทั้งตารางไม่มี take"
      // มากรองเอาตัวแรกที่เจอฝั่ง JS — โตไม่มีขีดจำกัดตามประวัติที่สะสมไปเรื่อยๆ ต่างจาก issueTxns
      // ข้างบนที่ตั้งใจ cap ไว้ 100 แถว
      prisma.stockTransaction.findMany({
        where: { txnType: "receive", vendorId: { not: null } },
        distinct: ["stockItemId"],
        orderBy: { createdAt: "desc" },
        select: { stockItemId: true, unitPrice: true, vendor: { select: { name: true } } },
      }),
      // ค้างเบิก — ดู "รายชิ้น" (ProcurementRequestItem) ไม่ใช่สถานะใบ จึงครอบคลุมใบที่จ่ายไปแล้วบางชิ้น
      // กรองใบที่ถูกลบ/ตีกลับ/ยกเลิกออก ไม่งั้นรายการที่ไม่มีใครจะจ่ายแล้วยังค้างเป็นตัวเลขตลอดไป
      prisma.procurementRequestItem.findMany({
        where: {
          status: { in: ["pending", "awaiting_stock"] },
          request: { deletedAt: null, status: { notIn: ["rejected", "cancelled"] } },
        },
        select: {
          id: true, itemDescription: true, quantity: true, issuedQty: true, status: true,
          stockItemId: true, createdStockItemId: true,
          request: { select: { requestNo: true, reporterName: true, department: { select: { name: true } } } },
        },
        orderBy: { id: "desc" },
      }),
    ]);
    // unstable_cache เก็บผลลัพธ์ด้วย JSON.stringify/parse ล้วน ๆ (ดูคอมเมนต์ใน CLAUDE.md
    // "unstable_cache serializes with JSON.stringify/parse — Date becomes string on cache hit")
    // — cache miss ครั้งแรก item.warrantyEnd ยังเป็น Date จริง แต่ cache hit ครั้งถัดไปจะกลายเป็น
    // string ธรรมดา แล้ว `.toISOString()` ที่บรรทัดข้างล่าง (`rows` mapping) จะ throw ทันที
    // แปลงเป็นสตริงวันที่ล้วนตรงนี้เลย (ก่อน return ออกจากฟังก์ชัน cache) กันปัญหาถาวร
    const itemsSafe = items.map((i) => ({ ...i, warrantyEnd: i.warrantyEnd ? i.warrantyEnd.toISOString().slice(0, 10) : null }));
    // Decimal → number ตรงนี้ด้วย เหตุผลเดียวกับ warrantyEnd (JSON round-trip ของ unstable_cache)
    const latestReceivesSafe = latestReceives.map((t) => ({ ...t, unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null }));
    return { items: itemsSafe, departments, categories, employees, sites, issueTxns, monthTxns, vendors, latestReceives: latestReceivesSafe, pendingItems };
  },
  ["stock-page-data"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.stock] }
);

export default async function StockPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const [{ items, departments, categories, employees, sites, issueTxns, monthTxns, vendors, latestReceives, pendingItems }, stockBrands, stockUnits, stockLocations, stockVariantLabels] = await Promise.all([
    getCachedStockData(),
    getStockBrands(),
    getStockUnits(),
    getStockLocations(),
    getStockVariantLabels(),
  ]);
  // preset ทั่วไป + หน่วยที่เคยกรอกไว้จริง ผสานกันเป็น options เดียว
  const unitOptions = Array.from(new Set([...UNIT_PRESETS, ...stockUnits])).sort();
  const latestVendorByItem = new Map<number, string>();
  for (const t of latestReceives) {
    if (!latestVendorByItem.has(t.stockItemId) && t.vendor) latestVendorByItem.set(t.stockItemId, t.vendor.name);
  }

  // จับกลุ่ม "สินค้าเดียวกัน คนละตัวเลือก (สี/ขนาด)" ด้วย name+brand+model normalize แบบเดียวกับ
  // ตัวกันสร้างซ้ำใน createStockItem — ใช้นับ siblingCount ติดป้าย "+N ตัวเลือก" ในตาราง ไม่ต้อง query เพิ่ม
  const productKey = (i: { name: string; brand: string | null; model: string | null }) =>
    `${i.name.trim().toLowerCase()}|${(i.brand ?? "").trim().toLowerCase()}|${(i.model ?? "").trim().toLowerCase()}`;
  const groupSize = new Map<string, number>();
  for (const i of items) { const k = productKey(i); groupSize.set(k, (groupSize.get(k) ?? 0) + 1); }

  const rows: StockRow[] = items.map((i) => ({
    id: i.id,
    sku: i.sku,
    barcode: i.barcode,
    name: i.name,
    brand: i.brand,
    model: i.model,
    variantLabel: i.variantLabel,
    categoryId: i.categoryId,
    categoryName: i.category?.nameTh ?? null,
    unit: i.unit,
    onHand: i.onHand,
    reorderLevel: i.reorderLevel,
    location: i.location,
    unitPrice: i.unitPrice ? Number(i.unitPrice) : null,
    warrantyEnd: i.warrantyEnd,
    canConvertToAsset: i.canConvertToAsset,
    latestVendor: latestVendorByItem.get(i.id) ?? null,
    siblingCount: (groupSize.get(productKey(i)) ?? 1) - 1,
  }));

  const lowCount = rows.filter((r) => r.onHand <= 0 || (r.reorderLevel > 0 && r.onHand <= r.reorderLevel)).length;
  // แถบ "ต้องเติมสต็อก" — หมดก่อน แล้วค่อยใกล้หมด, เรียงคงเหลือน้อยสุดก่อนในแต่ละกลุ่ม
  const restockItems: RestockItem[] = rows
    .filter((r) => r.onHand <= 0 || (r.reorderLevel > 0 && r.onHand <= r.reorderLevel))
    .map((r) => ({ id: r.id, name: r.name, unit: r.unit, onHand: r.onHand, reorderLevel: r.reorderLevel, status: r.onHand <= 0 ? ("out" as const) : ("low" as const) }))
    .sort((a, b) => (a.status === b.status ? a.onHand - b.onHand : a.status === "out" ? -1 : 1));
  // แท็บ "ต้องสั่ง" — ยอดสำหรับเขียน PR (สูตรอยู่ lib/stock-reorder.ts ที่เดียว)
  const reorder = buildReorderRows(
    items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, onHand: i.onHand, reorderLevel: i.reorderLevel, brand: i.brand, model: i.model, categoryName: i.category?.nameTh ?? null })),
    pendingItems.filter((i) => i.status === "awaiting_stock").map((i) => ({
      stockItemId: i.stockItemId ?? i.createdStockItemId ?? null,
      itemDescription: i.itemDescription, quantity: i.quantity, issuedQty: i.issuedQty,
      requestNo: i.request.requestNo, reporterName: i.request.reporterName,
    })),
    latestReceives.map((t) => ({ stockItemId: t.stockItemId, vendorName: t.vendor?.name ?? null, unitPrice: t.unitPrice })),
  );
  const employeeOptions = employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  const inventoryValue = items.reduce((sum, i) => sum + i.onHand * (i.unitPrice ? Number(i.unitPrice) : 0), 0);
  const issueHistory: StockIssueRow[] = issueTxns.map((t) => ({
    id: t.id,
    itemName: t.stockItem?.name ?? "-",
    quantity: t.quantity,
    unit: t.stockItem?.unit ?? "",
    issueType: t.issueType,
    recipient: t.issueType === "customer" ? (t.recipientOrg ?? "-") : (t.employee?.fullName ?? t.recipientName ?? t.department?.name ?? "-"),
    createdAssetId: t.createdAsset?.assetId ?? null,
    txnDate: t.txnDate,
  }));
  const recentIssues = issueHistory.slice(0, 10);
  // เบิกบ่อยเดือนนี้ — รวมจำนวนและนับครั้งต่อรายการ (ตรรกะเดียวกับ byItem ใน /stock/report แต่จำกัดเดือนปัจจุบัน)
  const issuedMap = new Map<string, { qty: number; times: number }>();
  for (const t of monthTxns) {
    const k = t.stockItem?.name ?? "-";
    const cur = issuedMap.get(k) ?? { qty: 0, times: 0 };
    issuedMap.set(k, { qty: cur.qty + t.quantity, times: cur.times + 1 });
  }
  const topIssued = Array.from(issuedMap.entries())
    .map(([name, v]) => ({ name, qty: v.qty, times: v.times }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  const stats: StockStats = {
    totalItems: rows.length,
    lowCount,
    inventoryValue,
    monthIssueCount: monthTxns.length,
    monthCustomer: monthTxns.filter((t) => t.issueType === "customer").length,
    monthInternal: monthTxns.filter((t) => t.issueType !== "customer").length,
    recentIssues,
    pendingIssueCount: pendingItems.filter((i) => i.status === "pending").length,
    awaitingStockCount: pendingItems.filter((i) => i.status === "awaiting_stock").length,
    topIssued,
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
    pending: pendingItems.map((i) => ({
      id: i.id,
      primary: `${i.itemDescription} ×${i.quantity}`,
      secondary: `${i.request.requestNo} · ${i.request.reporterName}${i.request.department ? ` (${i.request.department.name})` : ""}`,
      meta: i.status === "pending" ? "พร้อมจ่าย" : "รอของเข้า",
      badge: i.status === "pending" ? "พร้อมจ่าย" : "รอของเข้า",
      href: `/procurement/${i.request.requestNo}`,
    })),
  };

  return (
    <PageShell subnav={<StockSubnav />}
      title="คลังอุปกรณ์สิ้นเปลือง"
      subtitle={`${rows.length} รายการ${lowCount > 0 ? ` · ${lowCount} รายการใกล้หมด/หมด` : ""}`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <StockScanButton />
        <Link href="/stock/report/by-department" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          <Building2 className="h-3.5 w-3.5" /> เบิกรายแผนก / รายคน
        </Link>
        <Link href="/stock/report" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          <FileBarChart className="h-3.5 w-3.5" /> รายงาน PDF
        </Link>
      </div>
      <StockDashboard
        stats={stats} lists={stockLists} rows={rows} restockItems={restockItems} issueHistory={issueHistory}
        reorder={reorder} initialTab={tab === "reorder" ? "low" : undefined}
        departments={departments} categories={categories} employees={employeeOptions} sites={sites}
        vendorNames={vendors.map((v) => v.name)} brands={stockBrands} units={unitOptions} locations={stockLocations} variantLabels={stockVariantLabels}
      />
    </PageShell>
  );
}
