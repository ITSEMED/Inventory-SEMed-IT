import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLoanSteps, type LoanTimelineInput } from "./loan-timeline";

const base: LoanTimelineInput = {
  status: "requested",
  createdAt: "2026-08-01T03:00:00.000Z",
  approvedAt: null,
  handoverAt: null,
  returnedAt: null,
};

const states = (l: Partial<LoanTimelineInput>) =>
  buildLoanSteps({ ...base, ...l }).map((s) => s.state);

test("ขอยืม: ผ่านขั้นแรกแล้ว กำลังรออนุมัติ", () => {
  assert.deepEqual(states({ status: "requested" }), ["done", "active", "todo", "todo"]);
});

test("อนุมัติแล้ว: กำลังรอส่งมอบ", () => {
  assert.deepEqual(states({ status: "approved" }), ["done", "done", "active", "todo"]);
});

test("ส่งมอบแล้ว: กำลังรอรับคืน", () => {
  assert.deepEqual(states({ status: "picked_up" }), ["done", "done", "done", "active"]);
});

test("รับคืนแล้ว: จบครบทุกขั้น ไม่มีขั้นไหนค้าง", () => {
  assert.deepEqual(states({ status: "returned" }), ["done", "done", "done", "done"]);
});

test("ยกเลิก: ขั้นที่ทำไปแล้วยังนับว่าผ่าน แต่ต้องไม่มีขั้นไหนเป็น active", () => {
  const s = states({ status: "cancelled" });
  assert.equal(s.filter((x) => x === "active").length, 0, "ใบที่ยกเลิกแล้วไม่ได้กำลังรออะไรอยู่");
  assert.deepEqual(s, ["done", "todo", "todo", "todo"]);
});

test("ต้องมีขั้นที่กำลังรอได้มากสุดขั้นเดียว — นี่คือจุดที่เดิมพัง (ทุกขั้นหน้าตาเหมือนกัน)", () => {
  for (const status of ["requested", "approved", "picked_up", "returned", "cancelled"] as const) {
    const n = states({ status }).filter((x) => x === "active").length;
    assert.ok(n <= 1, `${status}: มี active ${n} ขั้น`);
  }
});

test("ผ่านขั้นแล้วแต่ไม่มีวันที่ → บอกตรง ๆ ว่าไม่ได้บันทึกเวลา ไม่ใช่ขีดกลางลอย ๆ", () => {
  // ข้อมูลจริงเป็นแบบนี้: LN-2569-0002 สถานะ returned แต่ handoverAt/returnedAt เป็น null
  const steps = buildLoanSteps({ ...base, status: "returned" });
  assert.equal(steps[1].hint, "ไม่ได้บันทึกเวลา");
  assert.equal(steps[3].hint, "ไม่ได้บันทึกเวลา");
});

test("ขั้นที่ยังไม่ถึงต้องไม่มี hint — ไม่มีอะไรจะรายงาน", () => {
  const steps = buildLoanSteps({ ...base, status: "requested" });
  assert.equal(steps[2].hint, undefined);
  assert.equal(steps[3].hint, undefined);
});

test("มีวันที่จริงต้องแสดงวันที่นั้น", () => {
  const steps = buildLoanSteps({ ...base, status: "picked_up", handoverAt: "2026-08-05T04:30:00.000Z" });
  assert.notEqual(steps[2].hint, "ไม่ได้บันทึกเวลา");
  assert.ok(steps[2].hint && !steps[2].hint.includes("Invalid"), `hint ผิดรูป: ${steps[2].hint}`);
});
