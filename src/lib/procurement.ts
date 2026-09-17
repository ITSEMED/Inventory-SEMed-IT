// โมดูลบริสุทธิ์ (ไม่ใช่ server action) — ใช้ร่วมกันระหว่าง UI และ actions
import type { ProcurementStatus } from "@prisma/client";

// flow เบิก: รอดำเนินการ → (ตรวจของชำรุด) → (รอสั่งของ) → จ่ายแล้ว
// reuse enum เดิม: verified = "กำลังตรวจสอบของชำรุด", ordered = "รอสั่งของ" (ไม่ทำ migration)
/**
 * `approved` กลับมาเขียนได้แล้วผ่าน `setProcStatus` (2569-09-16 — เดิมมีแต่ `verifyRequest`/
 * `approveRequest` ที่ไม่เคยถูกเรียกจาก UI เลยแล้วถูกลบทิ้ง ทำให้แถว "อนุมัติจัดซื้อ" ในหน้ารายละเอียด
 * ว่างตลอดกาล — ดูข้อ A4 ใน `vectorized-marinating-thimble.md`) เป็นขั้นภายใน (IT เท่านั้นที่เห็น)
 * คั่นระหว่าง "ตรวจของชำรุด" กับ "รอสั่งของ" ไม่มีคอลัมน์ของตัวเองบนบอร์ด (ยุบเข้า `ordered` เหมือนเดิม
 * ผ่าน `procColumnOf`) และไม่มีขั้นแยกบนตัวติดตามฝั่งผู้ขอ (ยุบเข้า `ordered` ใน `STEP_INDEX` เหมือนเดิม)
 * `received` ยังไม่มีใครเขียน คงไว้ในการแปลเพื่อให้แถวเก่าที่ค้างสถานะนี้ยังแสดงผลถูก
 * **ห้ามลบออกจาก enum โดยไม่ตรวจข้อมูลจริงก่อน** — เป็น migration ที่ย้อนยาก
 */
export const PROC_STATUS_TH: Record<ProcurementStatus, string> = {
  requested: "รอดำเนินการ",
  verified: "กำลังตรวจสอบอุปกรณ์ชำรุด",
  ordered: "รอสั่งของ / รอของเข้า",
  approved: "อนุมัติแล้ว",
  received: "ของเข้าแล้ว",
  issued: "จ่ายแล้ว",
  rejected: "ตีกลับ",
  cancelled: "ยกเลิก",
};

/** สถานะที่ IT ตั้งเองได้ระหว่างทาง (dropdown ในใบ) — เรียงตามลำดับ flow */
export const PROC_INTERIM: { key: "requested" | "verified" | "approved" | "ordered"; label: string }[] = [
  { key: "requested", label: "รอดำเนินการ" },
  { key: "verified", label: "กำลังตรวจสอบอุปกรณ์ชำรุด" },
  { key: "approved", label: "อนุมัติแล้ว (รอสั่งของ)" },
  { key: "ordered", label: "รอสั่งของ / รอของเข้า" },
];

/** ลำดับขั้นแสดงบน stepper หน้าติดตาม (รวม issued เป็นปลายทาง) */
export const PROC_STEPS: { key: ProcurementStatus; label: string }[] = [
  { key: "requested", label: "ส่งคำขอแล้ว" },
  { key: "verified", label: "ตรวจของชำรุด" },
  { key: "ordered", label: "รอสั่งของ" },
  { key: "issued", label: "จ่ายอุปกรณ์แล้ว" },
];

/** สถานะที่ปิดงานแล้ว (ไม่ต้องดำเนินการต่อ) */
export const PROC_CLOSED: ProcurementStatus[] = ["issued", "rejected", "cancelled"];

/** ผู้อนุมัติ/จ่ายอุปกรณ์ — เจ้าหน้าที่ IT เท่านั้น (แก้รายชื่อได้ที่นี่ที่เดียว) */
export const IT_APPROVERS: string[] = [
  "รัชชานนท์ เสือสิงห์ · เจ้าหน้าที่เทคโนโลยีสารสนเทศ",
  "จิรพงษ์ ยนแสง · หัวหน้ากลุ่มงานเทคโนโลยีสารสนเทศ",
  "ปรเมศวร์ พันธ์เรืองฤทธิ์ · เจ้าหน้าที่พัฒนาระบบ",
];

/**
 * คอลัมน์บนบอร์ด kanban ของหน้าคำขอเบิก
 * รวม approved/received (สถานะเก่าก่อนมี flow ปัจจุบัน) เข้ากับ "รอสั่งของ" กันตกหล่น
 */
export const PROC_COLUMNS = [
  { key: "requested", label: "รอดำเนินการ", accent: "sky", hint: "ยังไม่เริ่ม" },
  { key: "verified", label: "ตรวจของชำรุด", accent: "amber", hint: "กำลังตรวจสอบ" },
  { key: "ordered", label: "รอสั่งของ", accent: "violet", hint: "รอของเข้า" },
  { key: "issued", label: "จ่ายแล้ว", accent: "emerald", hint: "จ่ายอุปกรณ์แล้ว" },
  { key: "rejected", label: "ตีกลับ / ยกเลิก", accent: "rose", hint: "ปิดเรื่อง (ไม่จ่าย)" },
] as const;

export type ProcColumnKey = (typeof PROC_COLUMNS)[number]["key"];

/** สถานะคำขอ → คอลัมน์บนบอร์ด */
export function procColumnOf(status: ProcurementStatus): ProcColumnKey {
  switch (status) {
    case "requested":
      return "requested";
    case "verified":
      return "verified";
    case "approved":
    case "received":
    case "ordered":
      return "ordered"; // approved/received เป็นสถานะเก่าก่อนมี issue form → จัดกลุ่มรวมกับ "รอสั่งของ"
    case "rejected":
    case "cancelled":
      return "rejected"; // ตีกลับ/ยกเลิก แยกคอลัมน์ให้เห็นชัด (ไม่ปนกับที่จ่ายสำเร็จ)
    default:
      return "issued"; // issued → คอลัมน์จ่ายแล้ว
  }
}

// ─── รายการในคำขอ (Phase 8a) ────────────────────────────────────────────────
// NB: สถานะ "รายการ" คนละเรื่องกับสถานะ "ใบ" ข้างบน — ใบบอกว่าเรื่องนี้เดินไปถึงขั้นไหน
// รายการบอกว่าของชิ้นนี้จ่ายไปหรือยัง ใบเดียวจึงมีของที่จ่ายแล้วกับที่ยังค้างปนกันได้

export type ItemStatus = "pending" | "awaiting_stock" | "issued" | "cancelled";
export type IssueMode = "internal" | "customer" | "consumable" | "direct_asset";

export const PROC_ITEM_TH: Record<ItemStatus, string> = {
  pending: "รอจ่าย",
  awaiting_stock: "รอของเข้า",
  issued: "จ่ายแล้ว",
  cancelled: "ตัดออก",
};

/** สี badge ของสถานะรายการ — ใช้ร่วมทั้งหน้า IT (panel) และหน้าติดตามของผู้ขอ */
export const ITEM_STATUS_CLASS: Record<ItemStatus, string> = {
  pending:        "bg-violet/10 text-violet",
  awaiting_stock: "bg-warm/10 text-warm",
  issued:         "bg-primary/10 text-primary",
  cancelled:      "bg-muted text-muted-foreground",
};

export const ISSUE_MODE_TH: Record<IssueMode, { label: string; hint: string }> = {
  internal:     { label: "จ่ายให้พนักงาน (ออกเลขครุภัณฑ์)", hint: "ตัดจากคลัง แล้วสร้างอุปกรณ์ผูกกับผู้รับ" },
  customer:     { label: "ส่งมอบให้ลูกค้า",                  hint: "ตัดจากคลัง ไม่ออกเลขครุภัณฑ์ · บันทึกชื่อลูกค้าและประเภทข้อมูล (PDPA)" },
  consumable:   { label: "ของสิ้นเปลือง",                    hint: "ตัดจากคลังอย่างเดียว ไม่มีอุปกรณ์" },
  direct_asset: { label: "สร้างเป็นอุปกรณ์เลย (ไม่ผ่านคลัง)", hint: "ของที่ซื้อตรงจากจัดซื้อ — สร้างอุปกรณ์โดยไม่แตะคลัง" },
};

/**
 * สถานะใบที่ควรเป็นหลังรายการเปลี่ยน — null = ไม่ต้องแตะสถานะใบ
 * ต้องมีอย่างน้อย 1 รายการที่จ่ายจริงถึงจะถือว่า "จ่ายแล้ว"; ตัดออกล้วน = ยกเลิกทั้งใบ
 */
export function rollupRequestStatus(items: { status: ItemStatus }[]): "issued" | "cancelled" | null {
  if (items.length === 0) return null;
  if (items.some((i) => i.status === "pending" || i.status === "awaiting_stock")) return null;
  return items.some((i) => i.status === "issued") ? "issued" : "cancelled";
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
  const live = items.filter((i) => i.status !== "cancelled");
  return { done: live.filter((i) => i.status === "issued").length, total: live.length };
}

/**
 * "จ่ายแล้ว 3/5 ชิ้น" — นับเป็นชิ้น ไม่ใช่เป็นรายการ
 * ตั้งแต่รองรับจ่ายบางส่วน การนับเป็นรายการทำให้แถบความคืบหน้าโกหก:
 * ขอ 2 บรรทัด บรรทัดละ 5 ชิ้น จ่ายไป 9 ชิ้น จะขึ้นว่า "จ่ายแล้ว 1/2" ทั้งที่เหลืออีกชิ้นเดียว
 */
export function issuedQtyProgress(items: { status: ItemStatus; quantity: number; issuedQty: number }[]): { done: number; total: number } {
  const live = items.filter((i) => i.status !== "cancelled");
  return {
    done: live.reduce((n, i) => n + Math.min(i.issuedQty, i.quantity), 0),
    total: live.reduce((n, i) => n + i.quantity, 0),
  };
}

/** จ่ายไปแล้วบางส่วนแต่ยังไม่ครบ — ต้องแยกจาก "ยังไม่ได้เริ่มจ่ายเลย" ในการแสดงผล */
export function isPartiallyIssued(item: { status: ItemStatus; quantity: number; issuedQty: number }): boolean {
  return item.status !== "cancelled" && item.issuedQty > 0 && item.issuedQty < item.quantity;
}

// ─── ของค้างจ่าย ────────────────────────────────────────────────────────────
// "ค้างจ่าย" = ของที่ยังไม่ถึงมือคนขอ นับเป็น "ชิ้น" ไม่ใช่ "รายการ"
// แหล่งเดียวของทั้งระบบ — แถบสรุป แท็บกรอง และป้ายในแถวต้องนับชุดเดียวกัน
// ไม่งั้นผู้ใช้เห็น "ค้าง 12" ข้างบนแล้วกดกรองได้ 9 ใบ ซึ่งอธิบายไม่ได้

export type PendingReason = "ready" | "awaiting_stock";

export type OutstandingItem = { status: ItemStatus; quantity: number; issuedQty: number };

/** รายการนี้ยังมีของค้างอยู่ไหม (ตัดออกแล้ว/จ่ายครบแล้ว = ไม่ค้าง) */
export function isOutstanding(item: OutstandingItem): boolean {
  return item.status !== "cancelled" && item.issuedQty < item.quantity;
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
