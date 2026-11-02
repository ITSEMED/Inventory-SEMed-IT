/**
 * ข้อมูลของหน้า "ใช้จ่ายทั่วไปรายเดือน" (/budget/general-spend) — pure มีเทสต์คุม ADR 0027
 *
 * รวม 2 แหล่งเป็นแถวชนิดเดียว: ใบเบิกจ่าย (Expense) + รายการ PR ที่ได้ของแล้ว
 * ผู้ใช้ยืนยัน 2569-11-02 ว่าของที่สั่งผ่าน PR จะไม่ถูกลงซ้ำใน /budget/expenses ถ้าวันหนึ่งมีการลงซ้ำ ยอดจะนับสองรอบ
 */
import { expenseNet, type ExpenseAmountLike } from "@/lib/budget-expense-totals";
import { lineAmount, isUnpriced, type ReqLineQty } from "@/lib/budget/purchase-req.pure";

export type SpendRow = {
  key: string;
  source: "expense" | "pr";
  /** yyyy-mm-dd */
  date: string;
  /** 0 = ม.ค. */
  month: number;
  docNo: string;
  title: string;
  detail: string | null;
  category: string;
  /** ก่อน VAT / VAT / หัก ณ ที่จ่าย — มีเฉพาะใบเบิกจ่าย รายการ PR เก็บราคารวม VAT ก้อนเดียวจึงเป็น 0 */
  base: number;
  vat: number;
  wht: number;
  net: number;
  /** paid = จ่ายแล้วหรือได้ของแล้ว · committed = PO จองงบที่ยังไม่จ่าย */
  status: "paid" | "committed";
  project: string | null;
  unpriced: boolean;
};

const monthOf = (iso: string) => Number(iso.slice(5, 7)) - 1;

export function expenseToRow(e: ExpenseAmountLike & { id: number; date: string; docNo: string; title: string; vendorName: string | null; category: string; status: "paid" | "committed"; project: string | null }): SpendRow {
  return {
    key: `e${e.id}`, source: "expense", date: e.date, month: monthOf(e.date), docNo: e.docNo, title: e.title, detail: e.vendorName, category: e.category,
    base: Number(e.baseAmount), vat: Number(e.vatAmount), wht: Number(e.whtAmount), net: expenseNet(e), status: e.status, project: e.project, unpriced: false,
  };
}

export function prItemToRow(i: ReqLineQty & { id: number; receivedDate: string; itemName: string; unit: string | null; prNo: string | null; poNo: string | null; category: string }): SpendRow {
  const amount = lineAmount(i);
  return {
    key: `p${i.id}`, source: "pr", date: i.receivedDate, month: monthOf(i.receivedDate), docNo: i.prNo ?? "PR ไม่มีเลขใบ", title: i.itemName,
    detail: [`ได้ ${i.receivedQty}${i.unit ? ` ${i.unit}` : ""}`, i.poNo ? `PO ${i.poNo}` : null].filter(Boolean).join(" · "),
    category: i.category, base: 0, vat: 0, wht: 0, net: amount, status: "paid", project: null, unpriced: isUnpriced(i),
  };
}

export const sumNet = (rows: SpendRow[]) => rows.reduce((s, r) => s + r.net, 0);

/** ยอดของแต่ละเดือน 12 ช่อง แยกจ่ายแล้วกับจองงบ */
export function monthlyTotals(rows: SpendRow[]): { paid: number; committed: number }[] {
  const out = Array.from({ length: 12 }, () => ({ paid: 0, committed: 0 }));
  for (const r of rows) out[r.month][r.status] += r.net;
  return out;
}

/** เดือนที่เปิดมาเห็นก่อน: เดือนปัจจุบันถ้ามีรายการ ไม่งั้นเดือนล่าสุดที่มีรายการ ไม่งั้นเดือนปัจจุบัน */
export function defaultMonth(rows: SpendRow[], nowMonth: number): number {
  const now = Math.max(0, nowMonth);
  const months = rows.map((r) => r.month).filter((m) => m <= now);
  if (months.includes(now) || months.length === 0) return now;
  return Math.max(...months);
}

/** ข้อความเทียบเดือนก่อน — มกราคมไม่มีเดือนก่อนในปีงบเดียวกัน */
export function diffFromPrev(totals: number[], month: number): number | null {
  return month <= 0 ? null : totals[month] - totals[month - 1];
}
