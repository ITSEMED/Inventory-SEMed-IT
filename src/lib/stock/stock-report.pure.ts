/**
 * ตรรกะของรายงานคลัง (/stock/report และ /stock/report/by-department) — ไม่แตะฐานข้อมูล ทดสอบได้
 * หน้าจอ: components/stock/stock-report-nx-view.tsx, stock-dept-report-nx-view.tsx · PDF ใช้ตัวเลขชุดเดียวกัน
 */

/** กลุ่มของรายการตามแถบสรุป: รับเข้า · จ่ายใช้ในองค์กร · จ่ายให้ลูกค้า · อื่น ๆ (คืน ปรับยอด รายการเบิกที่ยกเลิกแล้ว และบรรทัดยกเลิก) */
export type FlowKey = "in" | "int" | "cus" | "oth";

export type FlowTxn = { txnType: string; issueType: string | null };

export function flowOf(t: FlowTxn): FlowKey {
  if (t.txnType === "receive") return "in";
  // issueType ว่าง = รายการเก่าก่อนมีการแยกชนิด นับเป็นใช้ในองค์กร (เหมือนรายงานรายแผนก)
  if (t.txnType === "issue") return t.issueType === "customer" ? "cus" : "int";
  return "oth";
}

/** มูลค่าของรายการ: ราคาที่บันทึกไว้กับรายการนั้นก่อน ถ้าไม่ได้บันทึกใช้ราคาต่อหน่วยปัจจุบันของรายการ · ไม่มีราคาเลย = 0 */
export function txnValue(quantity: number, txnUnitPrice: number | null, itemUnitPrice: number | null): number {
  return quantity * (txnUnitPrice ?? itemUnitPrice ?? 0);
}

export type StatementTxn = FlowTxn & {
  id: number;
  stockItemId: number;
  quantity: number;
  balanceAfter: number;
  /** เวลาของ txnDate (ms) — ใช้เรียงคู่กับ id */
  day: number;
  value: number;
};

export type StatementRow = {
  stockItemId: number;
  opening: number;
  received: number;
  issuedInternal: number;
  issuedCustomer: number;
  /** ส่วนต่างที่เหลือ = ปลายงวด − ยกมา − รับ + จ่าย (คืน ปรับยอด และรายการที่ยกเลิกซึ่งหักล้างกันเอง) */
  other: number;
  closing: number;
  issuedValue: number;
  /** จำนวนบรรทัดในช่วง — 0 = ไม่เคลื่อนไหว */
  lines: number;
};

/**
 * งบรับ-จ่ายรายรายการของช่วงหนึ่ง
 * ยกมา = คงเหลือหลังรายการสุดท้ายก่อนช่วง (ไม่มี = 0) · ปลายงวด = คงเหลือหลังรายการสุดท้ายในช่วง (ไม่มี = เท่ายกมา)
 * ใช้ balanceAfter ที่บันทึกไว้กับรายการ ไม่ไล่บวกลบเอง — "ปรับยอด" เก็บขนาดของส่วนต่างโดยไม่มีทิศทาง ไล่เองไม่ได้
 */
export function buildStatement(itemIds: number[], txnsInRange: StatementTxn[], openingByItem: Map<number, number>): StatementRow[] {
  const byItem = new Map<number, StatementTxn[]>();
  for (const t of txnsInRange) {
    const list = byItem.get(t.stockItemId);
    if (list) list.push(t); else byItem.set(t.stockItemId, [t]);
  }
  return itemIds.map((stockItemId) => {
    const list = byItem.get(stockItemId) ?? [];
    const opening = openingByItem.get(stockItemId) ?? 0;
    let last: StatementTxn | null = null;
    let received = 0, issuedInternal = 0, issuedCustomer = 0, issuedValue = 0;
    for (const t of list) {
      if (!last || t.day > last.day || (t.day === last.day && t.id > last.id)) last = t;
      const flow = flowOf(t);
      if (flow === "in") received += t.quantity;
      else if (flow === "int") { issuedInternal += t.quantity; issuedValue += t.value; }
      else if (flow === "cus") { issuedCustomer += t.quantity; issuedValue += t.value; }
    }
    const closing = last ? last.balanceAfter : opening;
    return {
      stockItemId, opening, received, issuedInternal, issuedCustomer,
      other: closing - opening - received + issuedInternal + issuedCustomer,
      closing, issuedValue, lines: list.length,
    };
  });
}

/** จำนวนเป็นข้อความมีเครื่องหมาย — 0 คืนข้อความว่าง (ช่องในตารางเว้นว่าง) */
export function signed(n: number): string {
  if (n === 0) return "";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-US")}`;
}
