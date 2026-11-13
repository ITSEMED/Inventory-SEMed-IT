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
  /** หมวดในทะเบียนอุปกรณ์ — ใช้ออกเลขครุภัณฑ์และเลือกไอคอนรูปย่อ ไม่ใช่ตัวจัดกลุ่มของหน้าคลัง */
  categoryId: number | null;
  categoryName: string | null;
  /** กลุ่มในคลัง (ตั้งค่า › กลุ่มคลังสต็อก) — ตัวกรอง ป้ายบนการ์ด และรอบนับสต็อก */
  groupId: number | null;
  groupName: string | null;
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
  /** signed URL ของรูป (อายุ 1 ชม.) — null = ยังไม่มีรูป */
  imageSrc: string | null;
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
export type StockFilter = "instock" | "all" | "ok" | "low" | "out" | "noreorder" | "incomplete";

type Leveled = { onHand: number; reorderLevel: number };

export function matchesStockFilter(r: Leveled & Partial<Missable>, filter: StockFilter): boolean {
  const lv = stockLevel(r.onHand, r.reorderLevel);
  switch (filter) {
    case "all": return true;
    case "instock": return lv !== "out";
    case "noreorder": return r.reorderLevel <= 0;
    case "incomplete": return stockMissing(r as Missable).length > 0;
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

/* ── จัดกลุ่มตามชนิดของ + ป้ายสี + เตือนชื่อซ้ำยี่ห้อ/รุ่น (docs/mockups/stock-naming-d.html, ผู้ใช้เลือก 2569-11-11) ── */

/** คีย์ของกลุ่ม: ชื่อรายการแบบไม่สนตัวพิมพ์เล็ก-ใหญ่และช่องว่าง — "แฟลชไดรฟ์  USB 2.0" กับ "แฟลชไดรฟ์ usb 2.0" อยู่กลุ่มเดียวกัน */
export function stockGroupKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export type StockGroup<T> = { key: string; rows: T[] };

/** รวมแถวที่ชื่อเดียวกันเป็นกลุ่ม ลำดับกลุ่มตามแถวแรกที่เจอ (รับแถวที่เรียงแล้ว ลำดับการเรียงจึงยังมีผล) · แถวในกลุ่มคงลำดับเดิม */
export function groupStockRows<T extends { name: string }>(rows: T[]): StockGroup<T>[] {
  const byKey = new Map<string, StockGroup<T>>();
  const out: StockGroup<T>[] = [];
  for (const r of rows) {
    const key = stockGroupKey(r.name);
    let g = byKey.get(key);
    if (!g) { g = { key, rows: [] }; byKey.set(key, g); out.push(g); }
    g.rows.push(r);
  }
  return out;
}

/** สรุปหัวกล่อง: หมวดและหน่วยแสดงเมื่อทุกแถวตรงกันเท่านั้น (ต่างหน่วยกันบวกยอดไม่ได้ → total = null) */
export function stockGroupSummary(rows: { onHand: number; unit: string; categoryName: string | null }[]): { total: number | null; unit: string | null; categoryName: string | null } {
  const units = new Set(rows.map((r) => r.unit));
  const cats = new Set(rows.map((r) => r.categoryName));
  const unit = units.size === 1 ? rows[0]?.unit ?? null : null;
  return {
    total: unit != null ? rows.reduce((s, r) => s + Math.max(0, r.onHand), 0) : null,
    unit,
    categoryName: cats.size === 1 ? rows[0]?.categoryName ?? null : null,
  };
}

/** ชื่อสีที่รู้จัก → สีจริงของป้าย · ค่าอื่น (เช่น "1.5 m") คืน null = ป้ายเทาเหมือนเดิม */
const SWATCH: Record<string, string> = {
  ดำ: "#111318", black: "#111318", ขาว: "#f8fafc", white: "#f8fafc", เทา: "#9ca3af", gray: "#9ca3af", grey: "#9ca3af",
  เงิน: "#c0c4cc", silver: "#c0c4cc", แดง: "#dc2626", red: "#dc2626", ชมพู: "#ec4899", pink: "#ec4899",
  ส้ม: "#f97316", orange: "#f97316", เหลือง: "#eab308", yellow: "#eab308", เขียว: "#16a34a", green: "#16a34a",
  ฟ้า: "#38bdf8", "sky blue": "#38bdf8", น้ำเงิน: "#2563eb", blue: "#2563eb", กรม: "#1e3a8a", กรมท่า: "#1e3a8a", navy: "#1e3a8a",
  ม่วง: "#7c3aed", purple: "#7c3aed", น้ำตาล: "#92400e", brown: "#92400e", ทอง: "#ca8a04", gold: "#ca8a04", ครีม: "#f5e6c8", cream: "#f5e6c8",
};
export function stockSwatch(label: string | null | undefined): string | null {
  if (!label) return null;
  const k = label.trim().toLowerCase().replace(/^สี\s*/, "");
  return SWATCH[k] ?? null;
}

/** สีที่ใช้บ่อย — ปุ่มลัดในฟอร์ม */
export const STOCK_QUICK_COLORS = ["ดำ", "ขาว", "เทา", "น้ำเงิน", "เขียว", "แดง"] as const;

/** คำในชื่อรายการที่ซ้ำกับยี่ห้อ/รุ่น (ไม่สนตัวพิมพ์) — ใช้เตือนเบา ๆ ในฟอร์ม ยังบันทึกได้ · คำสั้นกว่า 2 ตัวอักษรไม่นับ */
export function nameRepeats(name: string, brand: string, model: string): string[] {
  const n = name.toLowerCase();
  return [brand, model].map((v) => v.trim()).filter((v) => v.length >= 2 && n.includes(v.toLowerCase()));
}

/** ข้อมูลที่รายการยังขาด — ตัวกรอง "ข้อมูลไม่ครบ" และป้าย "ยังขาด" บนบัตร (docs/mockups/stock-complete.html) */
export type StockMissing = "image" | "price" | "location" | "reorder";
type Missable = { imageSrc: string | null; unitPrice: number | null; location: string | null; reorderLevel: number };
export const STOCK_MISSING_LABEL: Record<StockMissing, string> = { image: "รูป", price: "ราคา", location: "ที่เก็บ", reorder: "จุดสั่งซื้อ" };

export function stockMissing(r: Missable): StockMissing[] {
  const out: StockMissing[] = [];
  if (!r.imageSrc) out.push("image");
  if (r.unitPrice == null) out.push("price");
  if (!r.location?.trim()) out.push("location");
  if (r.reorderLevel <= 0) out.push("reorder");
  return out;
}

/** คีย์เทียบชื่อแบบหลวม: ไม่สนตัวพิมพ์ ช่องว่าง เครื่องหมาย และวรรณยุกต์/การันต์ (ไดร์ฟ = ไดรฟ์) */
function looseKey(s: string): string {
  return s.toLowerCase().replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, "").replace(/[\s\-_.,/()+]/g, "");
}

function editDistance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** ชื่อในคลังที่ "คล้าย" ชื่อที่พิมพ์แต่ไม่ตรงกัน (stockGroupKey ต่างกัน = จะแยกกลุ่ม) — ใช้เตือนในฟอร์ม
 *  คล้าย = ตัวเลขในชื่อตรงกันทุกตัว (32 GB ≠ 64 GB, ยาว 3 ≠ 10 เมตร) และคีย์หลวมตรงกัน หรือต่างกันไม่เกิน 2 ตัวอักษรเมื่อชื่อยาวพอ (≥ 6 ตัว)
 *  ใกล้สุดก่อน สูงสุด 3 ชื่อ */
export function similarStockNames(input: string, names: string[]): string[] {
  const key = stockGroupKey(input);
  const lk = looseKey(input);
  if (lk.length < 3) return [];
  const digits = input.replace(/\D/g, "");
  const seen = new Set<string>();
  const hits: { name: string; d: number }[] = [];
  for (const n of names) {
    const gk = stockGroupKey(n);
    if (gk === key || seen.has(gk) || n.replace(/\D/g, "") !== digits) continue;
    seen.add(gk);
    const nk = looseKey(n);
    const d = nk === lk ? 0 : Math.min(lk.length, nk.length) >= 6 ? editDistance(lk, nk, 2) : 3;
    if (d <= 2) hits.push({ name: n.trim(), d });
  }
  return hits.sort((a, b) => a.d - b.d || a.name.localeCompare(b.name, "th")).slice(0, 3).map((h) => h.name);
}
