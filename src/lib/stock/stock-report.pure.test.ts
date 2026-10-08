import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildStatement, flowOf, signed, txnValue, type StatementTxn } from "./stock-report.pure";

let seq = 0;
const txn = (stockItemId: number, txnType: string, quantity: number, balanceAfter: number, day: number, issueType: string | null = null, value = 0): StatementTxn =>
  ({ id: ++seq, stockItemId, txnType, issueType, quantity, balanceAfter, day, value });

describe("flowOf", () => {
  it("แยกรับเข้า จ่ายในองค์กร จ่ายลูกค้า และอื่น ๆ", () => {
    assert.equal(flowOf({ txnType: "receive", issueType: null }), "in");
    assert.equal(flowOf({ txnType: "issue", issueType: "internal" }), "int");
    assert.equal(flowOf({ txnType: "issue", issueType: null }), "int");
    assert.equal(flowOf({ txnType: "issue", issueType: "customer" }), "cus");
    for (const txnType of ["return", "adjust", "issue_cancelled", "cancel"]) assert.equal(flowOf({ txnType, issueType: "customer" }), "oth");
  });
});

describe("txnValue", () => {
  it("ใช้ราคาที่บันทึกกับรายการก่อน แล้วจึงราคาปัจจุบัน ไม่มีราคาเป็น 0", () => {
    assert.equal(txnValue(2, 100, 80), 200);
    assert.equal(txnValue(2, null, 80), 160);
    assert.equal(txnValue(2, null, null), 0);
    assert.equal(txnValue(2, 0, 80), 0);
  });
});

describe("buildStatement", () => {
  it("ยกมาจากรายการก่อนช่วง ปลายงวดจากรายการสุดท้ายในช่วง", () => {
    const rows = buildStatement([1], [
      txn(1, "receive", 5, 9, 10),
      txn(1, "issue", 2, 7, 11, "internal", 200),
      txn(1, "issue", 1, 6, 12, "customer", 100),
    ], new Map([[1, 4]]));
    assert.deepEqual(rows[0], { stockItemId: 1, opening: 4, received: 5, issuedInternal: 2, issuedCustomer: 1, other: 0, closing: 6, issuedValue: 300, lines: 3 });
  });

  it("รายการที่ไม่เคลื่อนไหว ปลายงวดเท่ายกมา · ไม่เคยมีรายการเป็น 0", () => {
    const rows = buildStatement([1, 2], [], new Map([[1, 7]]));
    assert.deepEqual(rows.map((r) => [r.opening, r.closing, r.lines]), [[7, 7, 0], [0, 0, 0]]);
  });

  it("คืน ปรับยอด และรายการที่ยกเลิก ลงช่องอื่น ๆ — รายการเบิกที่ยกเลิกหักล้างกับบรรทัดยกเลิก", () => {
    const rows = buildStatement([1], [
      txn(1, "issue_cancelled", 2, 8, 10, "internal", 500),
      txn(1, "cancel", 2, 10, 10),
      txn(1, "return", 1, 11, 11),
      txn(1, "adjust", 3, 8, 12),
    ], new Map([[1, 10]]));
    assert.equal(rows[0].issuedInternal, 0);
    assert.equal(rows[0].issuedValue, 0);
    assert.equal(rows[0].closing, 8);
    assert.equal(rows[0].other, -2);
  });

  it("รายการสุดท้ายตัดสินด้วยวันที่ก่อน แล้วจึงเลขที่ ไม่ขึ้นกับลำดับที่ส่งเข้ามา", () => {
    const a = txn(1, "receive", 1, 1, 5), b = txn(1, "receive", 1, 2, 5), c = txn(1, "receive", 1, 3, 4);
    assert.equal(buildStatement([1], [b, c, a], new Map())[0].closing, 2);
  });
});

describe("signed", () => {
  it("ใส่เครื่องหมาย และเว้นว่างเมื่อเป็น 0", () => {
    assert.equal(signed(1200), "+1,200");
    assert.equal(signed(-3), "−3");
    assert.equal(signed(0), "");
  });
});
