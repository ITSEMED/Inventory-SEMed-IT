/**
 * สูตรของทะเบียน PR ถึงฝ่ายจัดซื้อ (ADR 0027) — pure ไม่มี Prisma/IO มีเทสต์คุม
 * แหล่งเดียวของ "ค้างกี่ชิ้น" และ "รายการนี้สถานะอะไร" หน้าจอห้ามคิดเอง
 *
 * ความคืบหน้านับเป็น "รายการ" ไม่ใช่ "ชิ้น" เพราะฟอร์มจริงมีหน่วยปนกัน (ชิ้น/คู่/ไม่ระบุ) รวมเป็นชิ้นไม่ได้
 */

export type ReqLineQty = { quantity: number; receivedQty: number; rejectedQty: number; unitPrice: number | null };

/** waiting = ยังไม่ได้อะไร · partial = ได้บางส่วนและยังรออีก · done = ไม่เหลือของรอแล้ว (ได้อย่างน้อยบางส่วน) · rejected = ถูกปฏิเสธทั้งรายการ */
export type ReqLineStatus = "waiting" | "partial" | "done" | "rejected";

export function pendingQty(l: ReqLineQty): number {
  return Math.max(0, l.quantity - l.receivedQty - l.rejectedQty);
}

export function lineStatus(l: ReqLineQty): ReqLineStatus {
  if (l.rejectedQty >= l.quantity) return "rejected";
  if (pendingQty(l) === 0) return "done";
  return l.receivedQty > 0 ? "partial" : "waiting";
}

/** ยอดเงินของรายการ = จำนวนที่ได้จริง × ราคา — ยังไม่ใส่ราคานับเป็น 0 (ดู isUnpriced) */
export function lineAmount(l: ReqLineQty): number {
  return l.receivedQty * (l.unitPrice ?? 0);
}

/** ได้ของแล้วแต่ยังไม่ใส่ราคา → ยอดรวมยังต่ำกว่าจริง หน้าจอต้องเตือน */
export function isUnpriced(l: ReqLineQty): boolean {
  return l.receivedQty > 0 && l.unitPrice == null;
}

export type ReqSummary = { total: number; received: number; open: number; rejected: number; amount: number; unpriced: number; isOpen: boolean };

export function reqSummary(lines: ReqLineQty[]): ReqSummary {
  let received = 0, open = 0, rejected = 0, amount = 0, unpriced = 0;
  for (const l of lines) {
    const st = lineStatus(l);
    if (st === "rejected") rejected++;
    else if (st === "done") received++;
    else open++;
    amount += lineAmount(l);
    if (isUnpriced(l)) unpriced++;
  }
  return { total: lines.length, received, open, rejected, amount, unpriced, isOpen: open > 0 };
}

/** ตรวจผลที่ลงต่อรายการ — คืนข้อความ error ต่อช่อง (ว่าง = ผ่าน) ใช้ทั้งฟอร์มและ server action */
export function validateLineResult(input: { quantity: number; rejectedQty: number; receivedQty: number; unitPrice: number | null }): Record<string, string> {
  const errs: Record<string, string> = {};
  const max = input.quantity - input.rejectedQty;
  if (!Number.isInteger(input.receivedQty) || input.receivedQty < 0) errs.receivedQty = "จำนวนที่ได้ต้องเป็นจำนวนเต็มไม่ติดลบ";
  else if (input.receivedQty > max) errs.receivedQty = `ได้ไม่เกิน ${max} (ขอ ${input.quantity}${input.rejectedQty ? ` ถูกปฏิเสธ ${input.rejectedQty}` : ""})`;
  if (input.unitPrice != null && (!Number.isFinite(input.unitPrice) || input.unitPrice < 0)) errs.unitPrice = "ราคาต้องไม่ติดลบ";
  return errs;
}

/** แก้ใบ: ลดจำนวนที่ขอต่ำกว่าที่ลงผลไปแล้วไม่ได้ */
export function minEditableQty(l: Pick<ReqLineQty, "receivedQty" | "rejectedQty">): number {
  return Math.max(1, l.receivedQty + l.rejectedQty);
}
