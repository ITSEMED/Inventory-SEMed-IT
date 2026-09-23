/**
 * ยอดที่ต้องสั่ง (สำหรับเขียน PR ส่งฝ่ายจัดซื้อ) — pure ไม่มี Prisma/IO มีเทสต์คุม
 *
 * บริบท (ผู้ใช้ยืนยัน 2569-09-23): IT ไม่ได้เปิด PO เอง — IT เขียน PR เติมคลัง → ฝ่ายจัดซื้อซื้อ → ของมา
 * แล้ว IT รับเข้าคลังที่ /stock หน้านี้จึงตอบคำถามเดียว "รอบนี้ต้องเขียน PR สั่งอะไร เท่าไร"
 * โดยรวม 2 แหล่ง: (1) คลังต่ำกว่าจุดสั่งซื้อ (2) คำขอเบิกที่รายการเป็น "รอของเข้า"
 *
 * **แหล่งเดียวของสูตร** — แท็บ "ต้องสั่ง" ในหน้าคลังและตัวเลข "แนะนำสั่ง" ทุกที่ต้องเรียกจากที่นี่
 */

/** สูตร "ควรสั่ง" (ผู้ใช้เลือก): เติมให้ถึง 2 เท่าของจุดสั่งซื้อ + ยอดที่คำขอรออยู่
 *  เขียนเป็น "เป้า − คงเหลือ" เพื่อไม่สั่งเกินเมื่อคงเหลือพอจ่ายคำขอที่รออยู่แล้วบางส่วน
 *  (= reorderLevel×2 − onHand + waiting ตามที่ตกลง เมื่อคงเหลือต่ำกว่าเป้า) */
export function suggestedOrderQty(onHand: number, reorderLevel: number, waitingQty: number): number {
  const target = Math.max(0, reorderLevel) * 2 + Math.max(0, waitingQty);
  return Math.max(0, target - Math.max(0, onHand));
}

export type ReorderStockInput = {
  id: number; name: string; unit: string; onHand: number; reorderLevel: number;
  brand?: string | null; model?: string | null; categoryName?: string | null;
};

export type ReorderWaitingInput = {
  /** stockItemId ?? createdStockItemId — null = ขอเป็นข้อความ ยังไม่ผูกของในคลัง */
  stockItemId: number | null;
  itemDescription: string;
  quantity: number;
  issuedQty: number;
  requestNo: string;
  reporterName: string;
};

export type ReorderLastReceive = { stockItemId: number; vendorName: string | null; unitPrice: number | null };

export type ReorderRow = {
  stockItemId: number;
  name: string;
  detail: string | null;
  unit: string;
  onHand: number;
  reorderLevel: number;
  /** ชิ้นที่คำขอรออยู่ (ส่วนที่ยังไม่ได้จ่าย) */
  waitingQty: number;
  waitingRequests: { requestNo: string; reporterName: string; qty: number }[];
  suggested: number;
  /** out = หมด · low = ต่ำกว่าจุดสั่งซื้อ · waiting = มีคนรอแต่คลังไม่พอ */
  reason: "out" | "low" | "waiting";
  lastVendor: string | null;
  lastUnitPrice: number | null;
};

export type UnlinkedWaiting = { itemDescription: string; qty: number; requestNo: string; reporterName: string };

export function buildReorderRows(
  stock: ReorderStockInput[],
  waiting: ReorderWaitingInput[],
  lastReceives: ReorderLastReceive[],
): { rows: ReorderRow[]; unlinked: UnlinkedWaiting[] } {
  const waitingBy = new Map<number, ReorderWaitingInput[]>();
  const unlinked: UnlinkedWaiting[] = [];
  for (const w of waiting) {
    const qty = Math.max(0, w.quantity - w.issuedQty);
    if (qty === 0) continue;
    if (w.stockItemId == null) {
      unlinked.push({ itemDescription: w.itemDescription, qty, requestNo: w.requestNo, reporterName: w.reporterName });
      continue;
    }
    const list = waitingBy.get(w.stockItemId) ?? [];
    list.push(w);
    waitingBy.set(w.stockItemId, list);
  }
  const lastBy = new Map(lastReceives.map((r) => [r.stockItemId, r]));

  const rows: ReorderRow[] = [];
  for (const s of stock) {
    const ws = waitingBy.get(s.id) ?? [];
    const waitingQty = ws.reduce((n, w) => n + Math.max(0, w.quantity - w.issuedQty), 0);
    const out = s.onHand <= 0;
    const low = s.reorderLevel > 0 && s.onHand <= s.reorderLevel;
    const short = waitingQty > s.onHand;
    if (!out && !low && !short) continue;
    // หมดแต่ไม่มีจุดสั่งซื้อและไม่มีใครรอ = ของที่เลิกใช้/ไม่ได้ตั้งค่า — ยังโชว์ แต่ไม่เดาจำนวนให้
    const suggested = suggestedOrderQty(s.onHand, s.reorderLevel, waitingQty);
    const last = lastBy.get(s.id);
    rows.push({
      stockItemId: s.id,
      name: s.name,
      detail: [s.categoryName, [s.brand, s.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ") || null,
      unit: s.unit,
      onHand: s.onHand,
      reorderLevel: s.reorderLevel,
      waitingQty,
      waitingRequests: ws.map((w) => ({ requestNo: w.requestNo, reporterName: w.reporterName, qty: Math.max(0, w.quantity - w.issuedQty) })),
      suggested,
      reason: short ? "waiting" : out ? "out" : "low",
      lastVendor: last?.vendorName ?? null,
      lastUnitPrice: last?.unitPrice ?? null,
    });
  }
  // มีคนรออยู่ก่อน (ต้องได้ของไปใช้งานจริง) → หมด → ใกล้หมด · ในกลุ่มเดียวกันเรียงยอดควรสั่งมากก่อน
  const rank = { waiting: 0, out: 1, low: 2 } as const;
  rows.sort((a, b) => rank[a.reason] - rank[b.reason] || b.suggested - a.suggested || a.name.localeCompare(b.name, "th"));
  return { rows, unlinked };
}
