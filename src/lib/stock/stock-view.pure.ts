/**
 * ตรรกะของหน้าคลังอุปกรณ์สิ้นเปลืองในธีม nx (แบบ C — docs/mockups/stock-nx-minimal-c.html)
 * ไฟล์นี้จัดระดับ กรอง เรียง และคิดสัดส่วนของแท่งคงเหลือ — ยอด "ควรสั่ง" ยังมาจาก lib/stock-reorder.ts ที่เดียว
 */

export type StockRow = {
  id: number;
  sku: string | null;
  barcode: string | null;
  name: string;
  brand: string | null;
  model: string | null;
  variantLabel: string | null;
  categoryId: number | null;
  categoryName: string | null;
  unit: string;
  onHand: number;
  reorderLevel: number;
  location: string | null;
  unitPrice: number | null;
  /** วันหมดประกันล่าสุดที่รับเข้า (yyyy-mm-dd) — ใช้เติมค่าเริ่มต้นให้ฟอร์มเบิก */
  warrantyEnd: string | null;
  canConvertToAsset: boolean;
  /** ร้านที่ซื้อครั้งล่าสุด (จากประวัติ receive) — ไม่ใช่ผู้ขายคงที่ของสินค้า */
  latestVendor: string | null;
  /** จำนวนรายการอื่นที่ name+brand+model เดียวกัน (คนละสี/ตัวเลือก) — ไม่รวมแถวนี้เอง */
  siblingCount: number;
};

/** out = หมด · low = เหลือไม่เกินจุดสั่งซื้อ · ok = มีของพอ (รวมรายการที่ยังไม่ตั้งจุดสั่งซื้อและยังมีของ) */
export type StockLevel = "out" | "low" | "ok";

export function stockLevel(onHand: number, reorderLevel: number): StockLevel {
  if (onHand <= 0) return "out";
  if (reorderLevel > 0 && onHand <= reorderLevel) return "low";
  return "ok";
}

export const STOCK_LEVEL_LABEL: Record<StockLevel, string> = { ok: "มีของ", low: "ถึงจุดสั่งซื้อ", out: "หมด" };

/** เป้าเมื่อเติมของ = 2 เท่าของจุดสั่งซื้อ — ค่าเดียวกับที่ suggestedOrderQty ใช้ (lib/stock-reorder.ts) · 0 = ยังไม่ตั้งจุดสั่งซื้อ */
export function stockTarget(reorderLevel: number): number {
  return Math.max(0, reorderLevel) * 2;
}

/** สัดส่วนของแท่งคงเหลือ (ร้อยละ) — สเกลคือ 0 ถึงเป้า หรือถึงคงเหลือถ้ามากกว่าเป้า · markPct = null เมื่อยังไม่ตั้งจุดสั่งซื้อ */
export function bulletScale(onHand: number, reorderLevel: number): { scale: number; fillPct: number; markPct: number | null } {
  const on = Math.max(0, onHand);
  const re = Math.max(0, reorderLevel);
  const scale = Math.max(stockTarget(re), on, 1);
  return { scale, fillPct: (on / scale) * 100, markPct: re > 0 ? (re / scale) * 100 : null };
}

/**
 * instock = มีของ (ok + low) เป็นมุมมองเริ่มต้น — อะไหล่ที่สั่งมาเฉพาะงานเหลือ 0 หลังเบิกเข้าใบซ่อมและสะสมขึ้นเรื่อย ๆ
 * จึงไม่ให้ของหมดปนในมุมมองหลัก (docs/adr/0017) ของหมดดูได้ที่ out และ all
 */
export type StockFilter = "instock" | "all" | "ok" | "low" | "out" | "noreorder";

type Leveled = { onHand: number; reorderLevel: number };

export function matchesStockFilter(r: Leveled, filter: StockFilter): boolean {
  const lv = stockLevel(r.onHand, r.reorderLevel);
  switch (filter) {
    case "all": return true;
    case "instock": return lv !== "out";
    case "noreorder": return r.reorderLevel <= 0;
    default: return lv === filter;
  }
}

export function countLevels(rows: Leveled[]): Record<StockLevel, number> & { noReorder: number } {
  const c = { ok: 0, low: 0, out: 0, noReorder: 0 };
  for (const r of rows) {
    c[stockLevel(r.onHand, r.reorderLevel)] += 1;
    if (r.reorderLevel <= 0) c.noReorder += 1;
  }
  return c;
}

export type StockSort = "need" | "name" | "qty" | "value" | "location";

export const STOCK_SORT_LABEL: Record<StockSort, string> = {
  need: "ต้องเติมก่อน", name: "ชื่อ ก–ฮ", qty: "คงเหลือน้อยก่อน", value: "มูลค่ามากก่อน", location: "ตามที่เก็บ",
};

const LEVEL_RANK: Record<StockLevel, number> = { out: 0, low: 1, ok: 2 };

type Sortable = Leveled & { name: string; unitPrice: number | null; location: string | null };

export function inventoryValue(r: { onHand: number; unitPrice: number | null }): number {
  return Math.max(0, r.onHand) * (r.unitPrice ?? 0);
}

/** ตัวเทียบสำหรับ Array.sort — ทุกแบบใช้ชื่อเป็นตัวตัดสินเมื่อเท่ากัน ลำดับจึงนิ่งทุกครั้งที่เรนเดอร์ */
export function compareStock(sort: StockSort): (a: Sortable, b: Sortable) => number {
  const byName = (a: Sortable, b: Sortable) => a.name.localeCompare(b.name, "th");
  switch (sort) {
    case "name": return byName;
    case "qty": return (a, b) => a.onHand - b.onHand || byName(a, b);
    case "value": return (a, b) => inventoryValue(b) - inventoryValue(a) || byName(a, b);
    // ที่เก็บว่างไปอยู่ท้าย
    case "location": return (a, b) => {
      const la = a.location?.trim() ?? "", lb = b.location?.trim() ?? "";
      if (!la !== !lb) return la ? -1 : 1;
      return la.localeCompare(lb, "th") || byName(a, b);
    };
    default: return (a, b) => LEVEL_RANK[stockLevel(a.onHand, a.reorderLevel)] - LEVEL_RANK[stockLevel(b.onHand, b.reorderLevel)] || byName(a, b);
  }
}
