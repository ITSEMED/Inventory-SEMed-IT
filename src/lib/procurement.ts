// โมดูลบริสุทธิ์ (ไม่ใช่ server action) — ใช้ร่วมกันระหว่าง UI และ actions
import type { ProcurementStatus } from "@prisma/client";

// flow เบิก (2569-09-23 — ตรงกับงานจริงที่ผู้ใช้ยืนยัน):
//   รอพิจารณา → (ตรวจของชำรุด — บางใบ) → IT ตัดสินทีละรายการ: จ่าย / ไม่อนุมัติ / รอของเข้า → ปิดใบอัตโนมัติ
// "การจ่ายคือการอนุมัติ" ไม่มีขั้นอนุมัติแยก · การสั่งซื้อ (PR → PO) อยู่นอกระบบนี้ ฝ่ายจัดซื้อทำ
// ของมาถึงแล้ว IT รับเข้าคลังที่ /stock — ดู docs/adr/0020-*.md
/**
 * `approved`/`ordered`/`received` ยังอยู่ใน enum แต่ **ไม่มีทางเขียนแล้ว** (ตรวจ production 2569-09-23:
 * 0 แถว) คงไว้ในการแปลเพื่อให้แถวเก่า (ถ้ามี) ยังแสดงผลได้ — **ห้ามลบออกจาก enum** โดยไม่ตรวจข้อมูลจริงก่อน
 */
export const PROC_STATUS_TH: Record<ProcurementStatus, string> = {
  requested: "รอพิจารณา",
  verified: "ตรวจของชำรุด",
  ordered: "รอของเข้า",
  approved: "รอของเข้า",
  received: "รอของเข้า",
  issued: "จ่ายแล้ว",
  rejected: "ไม่อนุมัติ",
  cancelled: "ยกเลิก",
};

/** สถานะที่ IT ตั้งเองได้ (dropdown ในใบ) — ที่เหลือมาจากการตัดสินรายรายการ */
export const PROC_INTERIM: { key: "requested" | "verified"; label: string }[] = [
  { key: "requested", label: "รอพิจารณา" },
  { key: "verified", label: "ตรวจของชำรุด" },
];

/** สถานะที่ปิดงานแล้ว (ไม่ต้องดำเนินการต่อ) */
export const PROC_CLOSED: ProcurementStatus[] = ["issued", "rejected", "cancelled"];

/**
 * คอลัมน์บนบอร์ด / แท็บในรายการ / การ์ดสรุป — ทั้งสามที่ต้องนับจากชุดนี้ชุดเดียว
 * "รอของเข้า" ไม่ใช่สถานะของใบ แต่คำนวณจากรายการ (ดู procColumnOf) จึงลากการ์ดเข้าไม่ได้
 */
export const PROC_COLUMNS = [
  { key: "requested", label: "รอพิจารณา", accent: "sky", hint: "ยังไม่ตัดสิน" },
  { key: "verified", label: "ตรวจของชำรุด", accent: "amber", hint: "กำลังตรวจของเก่า" },
  { key: "awaiting", label: "รอของเข้า", accent: "violet", hint: "ของหมด รอรับเข้าคลัง" },
  { key: "issued", label: "จ่ายแล้ว", accent: "emerald", hint: "ปิดแล้ว" },
  { key: "rejected", label: "ไม่อนุมัติ / ยกเลิก", accent: "rose", hint: "ปิดเรื่อง (ไม่จ่าย)" },
] as const;

export type ProcColumnKey = (typeof PROC_COLUMNS)[number]["key"];

/** คอลัมน์ที่ลากการ์ดเข้าได้ (= ตั้งสถานะใบตรง ๆ) — ที่เหลือเกิดจากการตัดสินรายการเท่านั้น */
export const PROC_DROPPABLE: ProcColumnKey[] = ["requested", "verified"];

type ColumnItem = { status: ItemStatus; quantity?: number; issuedQty?: number };

/**
 * ใบนี้อยู่คอลัมน์ไหน — **แหล่งเดียว** ของบอร์ด แท็บ ตัวนับ และการ์ดสรุป
 * ลำดับ: ปิดแล้ว → จ่ายแล้ว/ไม่อนุมัติ-ยกเลิก · ยังมีรายการรอตัดสิน (pending) → ตรวจของชำรุด/รอพิจารณา
 * · รายการที่ยังค้างเป็น awaiting_stock ทั้งหมด → รอของเข้า · สถานะเก่า approved/ordered/received → รอของเข้า
 */
export function procColumnOf(status: ProcurementStatus, items: ColumnItem[] = []): ProcColumnKey {
  if (status === "issued") return "issued";
  if (status === "rejected" || status === "cancelled") return "rejected";
  const open = items.filter((i) => isOutstanding({ status: i.status, quantity: i.quantity ?? 1, issuedQty: i.issuedQty ?? 0 }));
  const hasPending = open.some((i) => i.status === "pending");
  if (!hasPending && open.some((i) => i.status === "awaiting_stock")) return "awaiting";
  if (status === "approved" || status === "ordered" || status === "received") return hasPending ? "requested" : "awaiting";
  return status === "verified" ? "verified" : "requested";
}

// ─── รายการในคำขอ (Phase 8a) ────────────────────────────────────────────────
// NB: สถานะ "รายการ" คนละเรื่องกับสถานะ "ใบ" ข้างบน — ใบบอกว่าเรื่องนี้เดินไปถึงขั้นไหน
// รายการบอกว่าของชิ้นนี้จ่ายไปหรือยัง ใบเดียวจึงมีของที่จ่ายแล้วกับที่ยังค้างปนกันได้

export type ItemStatus = "pending" | "awaiting_stock" | "issued" | "cancelled" | "rejected";
export type IssueMode = "internal" | "customer" | "consumable" | "direct_asset";

export const PROC_ITEM_TH: Record<ItemStatus, string> = {
  pending: "รอจ่าย",
  awaiting_stock: "รอของเข้า",
  issued: "จ่ายแล้ว",
  cancelled: "ตัดออก",
  rejected: "ไม่อนุมัติ",
};

/** สี badge ของสถานะรายการ — ใช้ร่วมทั้งหน้า IT (panel) และหน้าติดตามของผู้ขอ */
export const ITEM_STATUS_CLASS: Record<ItemStatus, string> = {
  pending:        "bg-violet/10 text-violet",
  awaiting_stock: "bg-warm/10 text-warm",
  issued:         "bg-primary/10 text-primary",
  cancelled:      "bg-muted text-muted-foreground",
  rejected:       "bg-destructive/10 text-destructive",
};

export const ISSUE_MODE_TH: Record<IssueMode, { label: string; hint: string }> = {
  internal:     { label: "จ่ายให้พนักงาน (ออกเลขครุภัณฑ์)", hint: "ตัดจากคลัง แล้วสร้างอุปกรณ์ผูกกับผู้รับ" },
  customer:     { label: "ส่งมอบให้ลูกค้า",                  hint: "ตัดจากคลัง ไม่ออกเลขครุภัณฑ์ · บันทึกชื่อลูกค้าและประเภทข้อมูล (PDPA)" },
  consumable:   { label: "ของสิ้นเปลือง",                    hint: "ตัดจากคลังอย่างเดียว ไม่มีอุปกรณ์" },
  direct_asset: { label: "สร้างเป็นอุปกรณ์เลย (ไม่ผ่านคลัง)", hint: "ของที่ซื้อตรงจากจัดซื้อ — สร้างอุปกรณ์โดยไม่แตะคลัง" },
};

/** รายการที่ "ไม่อยู่ในงาน" แล้ว (ตัดออก/ไม่อนุมัติ) — ไม่นับเป็นตัวหาร ไม่นับเป็นของค้าง */
export function isDropped(status: ItemStatus): boolean {
  return status === "cancelled" || status === "rejected";
}

/**
 * สถานะใบที่ควรเป็นหลังรายการเปลี่ยน — null = ไม่ต้องแตะสถานะใบ
 * มีรายการจ่ายจริงอย่างน้อย 1 = จ่ายแล้ว · ไม่มีเลยแต่มีรายการที่ IT ไม่อนุมัติ = ไม่อนุมัติ · ตัดออกล้วน = ยกเลิก
 */
export function rollupRequestStatus(items: { status: ItemStatus; issuedQty?: number }[]): "issued" | "rejected" | "cancelled" | null {
  if (items.length === 0) return null;
  if (items.some((i) => i.status === "pending" || i.status === "awaiting_stock")) return null;
  // "จ่ายจริง" ดูจากของที่ออกไปแล้ว ไม่ใช่แค่สถานะของบรรทัด — บรรทัดที่จ่ายไปบางส่วนแล้วถูกตัดส่วนที่เหลือ/ยกเลิก
  // มีสถานะ cancelled แต่ issuedQty > 0 · เดิมดูแค่ status === "issued" ใบที่ของออกไปแล้วจึงถูกปิดเป็น "ไม่อนุมัติ"/"ยกเลิก"
  if (items.some((i) => i.status === "issued" || (i.issuedQty ?? 0) > 0)) return "issued";
  return items.some((i) => i.status === "rejected") ? "rejected" : "cancelled";
}

/** ทางจ่ายที่ระบบเสนอให้ก่อน — คนใช้กด "เปลี่ยน" เพื่อเลือกทางอื่นได้เสมอ */
export function suggestIssueMode(
  item: { stockItemId: number | null },
  stock: { canConvertToAsset: boolean; onHand: number } | null
): IssueMode {
  if (item.stockItemId == null || stock == null) return "direct_asset";
  return stock.canConvertToAsset ? "internal" : "consumable";
}

export function nextLineNo(items: { lineNo: number }[]): number {
  return items.reduce((max, i) => Math.max(max, i.lineNo), 0) + 1;
}

/** ตรวจรายการที่กรอกมาจากฟอร์ม — คืนข้อความผิดพลาดภาษาไทย หรือ null ถ้าผ่าน */
export function validateItems(items: { itemDescription: string; quantity: number }[]): string | null {
  if (items.length === 0) return "ต้องมีอย่างน้อย 1 รายการ";
  for (let i = 0; i < items.length; i++) {
    if (!items[i].itemDescription?.trim()) return `รายการที่ ${i + 1}: ต้องระบุอุปกรณ์`;
    if (!Number.isFinite(items[i].quantity) || items[i].quantity < 1) return `รายการที่ ${i + 1}: จำนวนต้องมากกว่า 0`;
    // เดิมไม่มีเพดานบน — พิมพ์ผิด/ตั้งใจกวนก็ส่ง 1,000,000 ชิ้นได้ โผล่ตรงใน Discord webhook + dashboard ทันที
    if (items[i].quantity > 999) return `รายการที่ ${i + 1}: จำนวนต้องไม่เกิน 999 ชิ้นต่อรายการ`;
  }
  return null;
}

/** "จ่ายแล้ว 2/3 รายการ" — ตัวหารไม่นับรายการที่ถูกตัดออก */
export function issuedProgress(items: { status: ItemStatus }[]): { done: number; total: number } {
  const live = items.filter((i) => !isDropped(i.status));
  return { done: live.filter((i) => i.status === "issued").length, total: live.length };
}

/**
 * "จ่ายแล้ว 3/5 ชิ้น" — นับเป็นชิ้น ไม่ใช่เป็นรายการ
 * ตั้งแต่รองรับจ่ายบางส่วน การนับเป็นรายการทำให้แถบความคืบหน้าโกหก:
 * ขอ 2 บรรทัด บรรทัดละ 5 ชิ้น จ่ายไป 9 ชิ้น จะขึ้นว่า "จ่ายแล้ว 1/2" ทั้งที่เหลืออีกชิ้นเดียว
 */
export function issuedQtyProgress(items: { status: ItemStatus; quantity: number; issuedQty: number }[]): { done: number; total: number } {
  const live = items.filter((i) => !isDropped(i.status));
  return {
    done: live.reduce((n, i) => n + Math.min(i.issuedQty, i.quantity), 0),
    total: live.reduce((n, i) => n + i.quantity, 0),
  };
}

/**
 * สถานะของบรรทัดหลังจ่ายหนึ่งครั้ง — ครบ = จ่ายแล้ว · ยังขาดและของในคลังหมด = รอของเข้า · ยังขาดแต่ของยังมี = รอจ่ายต่อ (pending)
 * onHandLeft = คงเหลือในคลังหลังตัดครั้งนี้ · null = การจ่ายครั้งนี้ไม่ได้ตัดคลัง (ออกเลขครุภัณฑ์ใหม่ทีละเครื่อง) ระบบไม่รู้ยอด ถือว่าจ่ายต่อได้
 * เดิมจ่ายไม่ครบตั้งเป็น "รอของเข้า" เสมอ ใบที่ของยังเหลือในคลังจึงขึ้นว่ารอของทั้งที่จ่ายต่อได้เลย (ผู้ใช้สั่งแก้ 2569-10-08)
 */
export function itemStatusAfterIssue(issuedQty: number, quantity: number, onHandLeft: number | null): "issued" | "pending" | "awaiting_stock" {
  if (issuedQty >= quantity) return "issued";
  return onHandLeft == null || onHandLeft > 0 ? "pending" : "awaiting_stock";
}

/**
 * รายการนี้ยังจ่าย/รับเข้าคลังได้ไหม — คืนข้อความเหตุผลถ้าไม่ได้ · null = ได้
 * เดิมจ่ายบล็อกแค่รายการที่ "ตัดออก" (cancelled) รายการที่ไม่อนุมัติ และรายการในใบที่ปิด/ยกเลิก/ลบไปแล้ว
 * ยังจ่ายของออกจากคลังได้ · ใช้ทั้ง issueRequestItem และ receiveItemToStock
 */
export function procItemActionBlockReason(
  item: { status: ItemStatus },
  request: { status: ProcurementStatus; deletedAt: Date | null },
): string | null {
  if (request.deletedAt) return "คำขอนี้ถูกลบแล้ว";
  if (request.status === "cancelled") return "คำขอนี้ถูกยกเลิกแล้ว";
  if (request.status === "rejected") return "คำขอนี้ไม่อนุมัติแล้ว";
  if (request.status === "issued") return "คำขอนี้ปิดแล้ว";
  if (item.status === "cancelled") return "รายการนี้ถูกตัดออกแล้ว";
  if (item.status === "rejected") return "รายการนี้ไม่อนุมัติแล้ว";
  if (item.status === "issued") return "รายการนี้จ่ายครบแล้ว";
  return null;
}

/** จ่ายไปแล้วบางส่วนแต่ยังไม่ครบ — ต้องแยกจาก "ยังไม่ได้เริ่มจ่ายเลย" ในการแสดงผล */
export function isPartiallyIssued(item: { status: ItemStatus; quantity: number; issuedQty: number }): boolean {
  return !isDropped(item.status) && item.issuedQty > 0 && item.issuedQty < item.quantity;
}

// ─── ของค้างจ่าย ────────────────────────────────────────────────────────────
// "ค้างจ่าย" = ของที่ยังไม่ถึงมือคนขอ นับเป็น "ชิ้น" ไม่ใช่ "รายการ"
// แหล่งเดียวของทั้งระบบ — แถบสรุป แท็บกรอง และป้ายในแถวต้องนับชุดเดียวกัน
// ไม่งั้นผู้ใช้เห็น "ค้าง 12" ข้างบนแล้วกดกรองได้ 9 ใบ ซึ่งอธิบายไม่ได้

export type PendingReason = "ready" | "awaiting_stock";

export type OutstandingItem = { status: ItemStatus; quantity: number; issuedQty: number };

/** รายการนี้ยังมีของค้างอยู่ไหม (ตัดออกแล้ว/จ่ายครบแล้ว = ไม่ค้าง) */
export function isOutstanding(item: OutstandingItem): boolean {
  return !isDropped(item.status) && item.issuedQty < item.quantity;
}

/** ค้างอยู่กี่ชิ้นในรายการนี้ */
export function outstandingQty(item: OutstandingItem): number {
  return isOutstanding(item) ? item.quantity - item.issuedQty : 0;
}

/**
 * ค้างเพราะอะไร — คนละคนต้องลงมือ
 * ready = ของพร้อม รอ IT กดจ่าย · awaiting_stock = รอร้านส่งของ ทำอะไรไม่ได้นอกจากตาม
 */
export function pendingReason(item: OutstandingItem): PendingReason | null {
  if (!isOutstanding(item)) return null;
  return item.status === "awaiting_stock" ? "awaiting_stock" : "ready";
}

export const PENDING_REASON_TH: Record<PendingReason, string> = {
  ready: "รอ IT จ่าย",
  awaiting_stock: "รอของเข้า",
};

/** สรุปของค้างในใบเดียว */
export function outstandingSummary(items: OutstandingItem[]): { qty: number; lines: number; ready: number; awaitingStock: number } {
  let qty = 0, lines = 0, ready = 0, awaitingStock = 0;
  for (const i of items) {
    const n = outstandingQty(i);
    if (n === 0) continue;
    qty += n;
    lines += 1;
    if (pendingReason(i) === "awaiting_stock") awaitingStock += n;
    else ready += n;
  }
  return { qty, lines, ready, awaitingStock };
}

// ─── จ่ายได้ไหม (หน้ารายการคำขอ แบบ "เคาน์เตอร์จ่ายของ") ─────────────────
// เทียบของที่ยังค้างของแต่ละบรรทัดกับคงเหลือในคลัง — onHand = null คือรายการที่ไม่ได้ผูกกับของในคลัง
// (พนักงานพิมพ์ชื่อเอง) ซึ่งระบบไม่รู้ยอด → "offstock" (ของนอกคลัง) ยังกดจ่ายได้ แต่ไม่บอกว่า "จ่ายได้เลย"
// และไม่นับเป็นจ่ายได้ตอนนี้ — เดิมขึ้นเขียว "จ่ายได้เลย" ทั้งที่ไม่มีของ (PR-20261014-0001, 2569-10-14)

export type LineIssueState = "go" | "short" | "offstock" | "wait" | "done" | "dropped";

export function lineIssueState(item: OutstandingItem, onHand: number | null): LineIssueState {
  if (isDropped(item.status)) return "dropped";
  const left = outstandingQty(item);
  if (left === 0) return "done";
  if (item.status === "awaiting_stock") return "wait";
  if (onHand == null) return "offstock";
  return onHand < left ? "short" : "go";
}

/** จำนวนชิ้นของใบนี้ที่จ่ายได้ตอนนี้ = ผลรวมของที่ค้างในบรรทัดที่ของในคลังพอ (ดูทีละบรรทัด ไม่หักกันข้ามบรรทัด) */
export function issuableNowQty(items: (OutstandingItem & { stockItemId: number | null })[], onHandOf: (stockItemId: number) => number | null): number {
  let n = 0;
  for (const i of items) {
    if (lineIssueState(i, i.stockItemId != null ? onHandOf(i.stockItemId) : null) === "go") n += outstandingQty(i);
  }
  return n;
}

export type PrepRow = { key: string; name: string; stockItemId: number | null; need: number; requests: number; onHand: number | null; short: number };

/**
 * ของที่ต้องเตรียม: รวมของที่ยังค้างจ่ายของทุกใบที่ยังไม่ปิด เทียบกับคงเหลือในคลัง
 * รวมตามของในคลัง (stockItemId) · รายการที่ไม่ผูกคลังรวมตามชื่อที่พิมพ์ · เรียงที่ขาดมากไว้บน แล้วตามจำนวนที่ต้องจ่าย
 */
export function prepList(
  requests: { status: ProcurementStatus; items: (OutstandingItem & { itemDescription: string; stockItemId: number | null })[] }[],
  onHandOf: (stockItemId: number) => number | null,
): PrepRow[] {
  const m = new Map<string, PrepRow & { seen: Set<number> }>();
  requests.forEach((r, idx) => {
    if (PROC_CLOSED.includes(r.status)) return;
    for (const i of r.items) {
      const need = outstandingQty(i);
      if (need === 0) continue;
      const key = i.stockItemId != null ? `s${i.stockItemId}` : `n${i.itemDescription.trim().toLowerCase()}`;
      const row = m.get(key) ?? { key, name: i.itemDescription, stockItemId: i.stockItemId, need: 0, requests: 0, onHand: i.stockItemId != null ? onHandOf(i.stockItemId) : null, short: 0, seen: new Set<number>() };
      row.need += need;
      row.seen.add(idx);
      m.set(key, row);
    }
  });
  return [...m.values()]
    .map(({ seen, ...row }) => ({ ...row, requests: seen.size, short: row.onHand != null ? Math.max(0, row.need - row.onHand) : 0 }))
    .sort((a, b) => b.short - a.short || b.need - a.need || a.name.localeCompare(b.name, "th"));
}

/** สรุปของค้างข้ามทั้งหน้า — ใบที่ปิดไปแล้ว (ตีกลับ/ยกเลิก) ไม่นับ ต่อให้มีรายการค้างค้างอยู่ */
export function outstandingAcrossRequests(
  requests: { status: ProcurementStatus; neededByDate?: string | null; items: OutstandingItem[] }[],
  now: Date = new Date()
): { qty: number; requests: number; overdueRequests: number } {
  let qty = 0, count = 0, overdueRequests = 0;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const r of requests) {
    if (PROC_CLOSED.includes(r.status)) continue;
    const s = outstandingSummary(r.items);
    if (s.qty === 0) continue;
    qty += s.qty;
    count += 1;
    if (r.neededByDate && new Date(r.neededByDate).getTime() < today) overdueRequests += 1;
  }
  return { qty, requests: count, overdueRequests };
}

// ─── ตัวกรองมุมมอง (การ์ดสรุป · แท็บรายการ · บอร์ด ใช้ชุดเดียวกัน) ───────────────
// ห้ามนับซ้ำเองที่อื่น — เดิมตัวนับหัวหน้า/แท็บ/แถบค้างจ่ายคิดคนละสูตร ตัวเลขเลยไม่ตรงกันข้ามโหมด

/** "open"/"closed" = แท็บ ต้องทำ / ปิดแล้ว ของหน้ารายการ (ใบยังไม่ปิด / ปิดแล้วตาม PROC_CLOSED) */
export type ProcViewFilter = "all" | "open" | "closed" | "pending" | "overdue" | ProcColumnKey;

/** แท็บที่ตัวกรองนี้อยู่ — ขั้นของงานค้าง + ทางลัดอยู่ใต้ "ต้องทำ", ผลลัพธ์อยู่ใต้ "ปิดแล้ว" */
export function procFilterTab(f: ProcViewFilter): "open" | "closed" | "all" {
  if (f === "all") return "all";
  return f === "closed" || f === "issued" || f === "rejected" ? "closed" : "open";
}

type FilterRow = {
  status: ProcurementStatus;
  neededByDate?: string | null;
  items: (ColumnItem & { quantity: number; issuedQty: number })[];
};

/** เลยวันที่ต้องการแล้วแต่ใบยังไม่ปิด (เทียบระดับ "วัน" ตามเวลาไทย — วันนี้ยังไม่ถือว่าเลย) */
export function isPastNeeded(r: { status: ProcurementStatus; neededByDate?: string | null }, now: Date = new Date()): boolean {
  if (PROC_CLOSED.includes(r.status) || !r.neededByDate) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return new Date(r.neededByDate).getTime() < today;
}

export function matchesProcFilter(r: FilterRow, f: ProcViewFilter, now: Date = new Date()): boolean {
  if (f === "all") return true;
  if (f === "open") return !PROC_CLOSED.includes(r.status);
  if (f === "closed") return PROC_CLOSED.includes(r.status);
  if (f === "pending") return !PROC_CLOSED.includes(r.status) && outstandingSummary(r.items).qty > 0;
  if (f === "overdue") return isPastNeeded(r, now);
  return procColumnOf(r.status, r.items) === f;
}

export function procFilterCounts(rows: FilterRow[], now: Date = new Date()): Record<ProcViewFilter, number> {
  const c = { all: rows.length, open: 0, closed: 0, pending: 0, overdue: 0 } as Record<ProcViewFilter, number>;
  for (const col of PROC_COLUMNS) c[col.key] = 0;
  for (const r of rows) {
    c[procColumnOf(r.status, r.items)]++;
    c[PROC_CLOSED.includes(r.status) ? "closed" : "open"]++;
    if (matchesProcFilter(r, "pending", now)) c.pending++;
    if (isPastNeeded(r, now)) c.overdue++;
  }
  return c;
}
