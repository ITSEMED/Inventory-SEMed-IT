import { unstable_cache } from "next/cache";
import { PageShell } from "@/components/layout/page-shell";
import { StockSubnav } from "@/components/layout/module-subnavs";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { prisma } from "@/lib/prisma";
import { StockNxView, type StockMoveRow } from "@/components/stock/stock-nx-view";
import type { StockRow } from "@/lib/stock/stock-view.pure";
import { formatDate } from "@/lib/utils";
import { getStockBrands, getStockUnits, getStockLocations, getStockVariantLabels } from "@/lib/lookups";
import { buildReorderRows } from "@/lib/stock-reorder";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { viewGate } from "@/components/layout/require-view";
import { getSignedUrls } from "@/lib/media";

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
    const [items, departments, categories, employees, sites, recentTxns, vendors, latestReceives, pendingItems, groups] = await Promise.all([
      prisma.stockItem.findMany({
        where: { isActive: true },
        include: { category: { select: { nameTh: true } }, group: { select: { name: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      prisma.assetCategory.findMany({ select: { id: true, code: true, nameTh: true }, orderBy: { code: "asc" } }),
      prisma.employee.findMany({ where: { isActive: true }, select: { id: true, fullName: true, department: { select: { name: true } } }, orderBy: { fullName: "asc" } }),
      prisma.site.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
      // รับ-จ่ายล่าสุดทุกชนิด (รับเข้า จ่ายออก คืน ปรับยอด) — มุมมอง "รับ-จ่ายล่าสุด" · ประวัติเต็มอยู่ที่ /movements ซึ่งแบ่งหน้าอยู่แล้ว
      prisma.stockTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
        select: {
          id: true, txnType: true, quantity: true, balanceAfter: true, note: true, issueType: true, txnDate: true, recipientName: true, recipientOrg: true, stockItemId: true,
          stockItem: { select: { name: true, unit: true } },
          employee: { select: { fullName: true } },
          department: { select: { name: true } },
          vendor: { select: { name: true } },
          createdAsset: { select: { assetId: true } },
        },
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
      // กลุ่มคลังสต็อก (ตั้งค่า › กลุ่มคลังสต็อก) — ต่อท้ายเสมอ (destructuring ของ Promise.all เป็นตามลำดับ)
      prisma.stockGroup.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    // unstable_cache เก็บผลลัพธ์ด้วย JSON.stringify/parse ล้วน ๆ (ดูคอมเมนต์ใน CLAUDE.md
    // "unstable_cache serializes with JSON.stringify/parse — Date becomes string on cache hit")
    // — cache miss ครั้งแรก item.warrantyEnd ยังเป็น Date จริง แต่ cache hit ครั้งถัดไปจะกลายเป็น
    // string ธรรมดา แล้ว `.toISOString()` ที่บรรทัดข้างล่าง (`rows` mapping) จะ throw ทันที
    // แปลงเป็นสตริงวันที่ล้วนตรงนี้เลย (ก่อน return ออกจากฟังก์ชัน cache) กันปัญหาถาวร
    const itemsSafe = items.map((i) => ({ ...i, warrantyEnd: i.warrantyEnd ? i.warrantyEnd.toISOString().slice(0, 10) : null }));
    // Decimal → number ตรงนี้ด้วย เหตุผลเดียวกับ warrantyEnd (JSON round-trip ของ unstable_cache)
    const latestReceivesSafe = latestReceives.map((t) => ({ ...t, unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null }));
    // วันที่จัดรูปเป็นข้อความตรงนี้ (เวลาไทย) — ค่าที่ออกจากฟังก์ชันแคชต้องเป็น JSON ล้วน
    const moves: StockMoveRow[] = recentTxns.map((t) => ({
      id: t.id,
      type: t.txnType,
      quantity: t.quantity,
      unit: t.stockItem?.unit ?? "",
      itemId: t.stockItemId,
      itemName: t.stockItem?.name ?? "รายการที่ถูกลบ",
      detail: (t.txnType === "cancel" ? [t.note] : t.txnType === "issue" || t.txnType === "issue_cancelled"
        ? [t.issueType === "customer" ? `ให้ลูกค้า ${t.recipientOrg ?? ""}`.trim() : "ใช้ในองค์กร", t.employee?.fullName ?? t.recipientName, t.department?.name, t.createdAsset ? `ขึ้นทะเบียนเป็น ${t.createdAsset.assetId}` : null]
        : [t.vendor?.name, t.employee?.fullName]).filter(Boolean).join(" · "),
      date: formatDate(t.txnDate),
      balanceAfter: t.balanceAfter,
    }));
    return { items: itemsSafe, departments, categories, employees, sites, moves, vendors, latestReceives: latestReceivesSafe, pendingItems, groups };
  },
  ["stock-page-data"],
  { revalidate: 60, tags: [PAGE_CACHE_TAGS.stock] }
);

export default async function StockPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  const { tab } = await searchParams;
  const [{ items, departments, categories, employees, sites, moves, vendors, latestReceives, pendingItems, groups }, stockBrands, stockUnits, stockLocations, stockVariantLabels] = await Promise.all([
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

  // ลิงก์รูปของทั้งหน้าขอครั้งเดียว (นอกแคชของหน้า เพราะ signed URL หมดอายุ 1 ชม.)
  const signed = await getSignedUrls(items.map((i) => i.imageUrl).filter((p): p is string => !!p));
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
    groupId: i.groupId,
    groupName: i.group?.name ?? null,
    unit: i.unit,
    onHand: i.onHand,
    reorderLevel: i.reorderLevel,
    location: i.location,
    unitPrice: i.unitPrice ? Number(i.unitPrice) : null,
    warrantyEnd: i.warrantyEnd,
    canConvertToAsset: i.canConvertToAsset,
    latestVendor: latestVendorByItem.get(i.id) ?? null,
    imageSrc: i.imageUrl ? signed[i.imageUrl] ?? null : null,
  }));

  // มุมมอง "ต้องสั่ง" — ยอดสำหรับเขียน PR (สูตรอยู่ lib/stock-reorder.ts ที่เดียว)
  const reorder = buildReorderRows(
    items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, onHand: i.onHand, reorderLevel: i.reorderLevel, brand: i.brand, model: i.model, categoryName: i.group?.name ?? null })),
    pendingItems.filter((i) => i.status === "awaiting_stock").map((i) => ({
      stockItemId: i.stockItemId ?? i.createdStockItemId ?? null,
      itemDescription: i.itemDescription, quantity: i.quantity, issuedQty: i.issuedQty,
      requestNo: i.request.requestNo, reporterName: i.request.reporterName,
    })),
    latestReceives.map((t) => ({ stockItemId: t.stockItemId, vendorName: t.vendor?.name ?? null, unitPrice: t.unitPrice })),
  );
  const lowCount = reorder.rows.length;

  return (
    <PageShell subnav={<StockSubnav />}
      title="คลังอุปกรณ์สิ้นเปลือง"
      subtitle={`${rows.length} รายการ${lowCount > 0 ? ` · ${lowCount} รายการต้องสั่ง` : ""}`}
    >
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <StockNxView
            rows={rows} reorder={reorder} moves={moves}
            pendingReady={pendingItems.filter((i) => i.status === "pending").length}
            pendingWaiting={pendingItems.filter((i) => i.status === "awaiting_stock").length}
            initialView={tab === "reorder" ? "order" : tab === "moves" ? "moves" : "shelf"}
            departments={departments} categories={categories} stockGroups={groups}
            employees={employees.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }))} sites={sites}
            vendorNames={vendors.map((v) => v.name)} brands={stockBrands} units={unitOptions} locations={stockLocations} variantLabels={stockVariantLabels}
          />
        </div>
      </div>
    </PageShell>
  );
}
