import { test } from "node:test";
import assert from "node:assert/strict";
import {
  personKey, departmentKey, filterIssueTxns,
  UNKNOWN_PERSON, UNKNOWN_DEPT, type IssueTxnLike,
} from "./stock-issue-filter";

function txn(p: Partial<IssueTxnLike>): IssueTxnLike {
  return { issueType: "internal", recipientName: null, employee: null, department: null, ...p };
}

test("personKey: ใช้ชื่อพนักงานก่อน", () => {
  assert.equal(personKey(txn({ employee: { fullName: "อนุรักษ์", department: null }, recipientName: "เก่" })), "อนุรักษ์");
});

test("personKey: ไม่มี employee ใช้ recipientName ที่พิมพ์เอง", () => {
  assert.equal(personKey(txn({ recipientName: "เก่" })), "เก่");
});

test("personKey: ไม่มีทั้งคู่ → กลุ่มไม่ระบุ (ต้องกรองได้ ไม่ใช่แถวตาย)", () => {
  assert.equal(personKey(txn({})), UNKNOWN_PERSON);
});

test("departmentKey: departmentId ที่บันทึกไว้ชนะแผนกของผู้รับ", () => {
  const t = txn({ department: { name: "บริหาร" }, employee: { fullName: "ก", department: { name: "ไอที" } } });
  assert.equal(departmentKey(t), "บริหาร");
});

test("departmentKey: ไม่มี departmentId ตกไปใช้แผนกของผู้รับ", () => {
  assert.equal(departmentKey(txn({ employee: { fullName: "ก", department: { name: "ไอที" } } })), "ไอที");
});

test("departmentKey: ไม่มีเลย → กลุ่มไม่ระบุ", () => {
  assert.equal(departmentKey(txn({})), UNKNOWN_DEPT);
});

test("filterIssueTxns: ไม่ส่งตัวกรอง → ได้ทุกแถว", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  assert.equal(filterIssueTxns(rows, {}).length, 2);
});

test("filterIssueTxns: กรองด้วยชื่อคน", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  assert.deepEqual(filterIssueTxns(rows, { person: "ก" }).map(personKey), ["ก"]);
});

test("filterIssueTxns: กรองด้วยแผนก ครอบทั้งแบบผูก departmentId ตรง ๆ และแบบได้จากแผนกของผู้รับ", () => {
  const rows = [
    txn({ department: { name: "บริหาร" }, recipientName: "ก" }),
    txn({ employee: { fullName: "ข", department: { name: "บริหาร" } } }),
    txn({ department: { name: "ไอที" }, recipientName: "ค" }),
  ];
  assert.equal(filterIssueTxns(rows, { dept: "บริหาร" }).length, 2);
});

test("filterIssueTxns: กรองกลุ่มไม่ระบุได้", () => {
  const rows = [txn({}), txn({ recipientName: "ก" })];
  assert.equal(filterIssueTxns(rows, { person: UNKNOWN_PERSON }).length, 1);
});

test("filterIssueTxns: ส่งทั้งคนและแผนก ต้อง and กัน ไม่ใช่ or", () => {
  const rows = [
    txn({ recipientName: "ก", department: { name: "บริหาร" } }),
    txn({ recipientName: "ก", department: { name: "ไอที" } }),
    txn({ recipientName: "ข", department: { name: "บริหาร" } }),
  ];
  assert.equal(filterIssueTxns(rows, { person: "ก", dept: "บริหาร" }).length, 1);
});

test("filterIssueTxns: ค่ากรองที่ไม่มีในข้อมูล → ว่าง ไม่ใช่ทั้งหมด (กัน filter หลุดเงียบ)", () => {
  const rows = [txn({ recipientName: "ก" })];
  assert.equal(filterIssueTxns(rows, { person: "ไม่มีคนนี้" }).length, 0);
});

test("filterIssueTxns: ค่ากรองเป็นสตริงว่าง = ไม่กรอง (URL ที่มี ?person= ค้างไว้)", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  assert.equal(filterIssueTxns(rows, { person: "" }).length, 2);
});

test("filterIssueTxns: recipientName มีช่องว่างท้ายชื่อ (พิมพ์มือตอนเบิก) ยังกรองด้วยชื่อที่ trim แล้วเจอ", () => {
  const rows = [txn({ recipientName: "สมชาย " })];
  assert.deepEqual(filterIssueTxns(rows, { person: "สมชาย" }).map(personKey), ["สมชาย"]);
});

test("filterIssueTxns: ไม่แตะ array เดิม", () => {
  const rows = [txn({ recipientName: "ก" }), txn({ recipientName: "ข" })];
  filterIssueTxns(rows, { person: "ก" });
  assert.equal(rows.length, 2);
});
