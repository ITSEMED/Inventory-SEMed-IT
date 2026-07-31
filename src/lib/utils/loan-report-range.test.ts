import { test } from "node:test";
import assert from "node:assert/strict";
import { loanReportWhere } from "./loan-report-range";

test("loanReportWhere: กรองด้วย createdAt ไม่ใช่ startDate", () => {
  const w = loanReportWhere(new Date("2026-07-01T00:00:00.000Z"), new Date("2026-07-31T23:59:59.999Z"));
  assert.ok("createdAt" in w, "ต้องกรองด้วยวันที่ทำรายการ");
  assert.ok(!("startDate" in w), "ห้ามกรองด้วยวันที่จะเริ่มใช้ — ใบที่สร้างวันนี้เพื่อใช้เดือนหน้าจะหายจากรายงาน");
});

test("loanReportWhere: ขอบเขตช่วงถูกส่งต่อครบทั้งสองด้าน", () => {
  const from = new Date("2026-07-01T00:00:00.000Z");
  const to = new Date("2026-07-31T23:59:59.999Z");
  assert.deepEqual(loanReportWhere(from, to), { createdAt: { gte: from, lte: to } });
});

// เคสจริงจากฐานข้อมูล: LN-2569-0001 สร้าง 31 ก.ค. แต่ระบุวันเริ่มใช้ 1 ส.ค.
test("loanReportWhere: ใบที่สร้างในช่วงแต่วันเริ่มใช้เป็นเดือนหน้า ต้องอยู่ในช่วงที่ query", () => {
  const from = new Date("2026-07-01T00:00:00.000Z");
  const to = new Date("2026-07-31T23:59:59.999Z");
  const loan = { createdAt: new Date("2026-07-31T10:00:00.000Z"), startDate: new Date("2026-08-01T00:00:00.000Z") };
  const w = loanReportWhere(from, to);
  const inRange = loan.createdAt >= w.createdAt.gte && loan.createdAt <= w.createdAt.lte;
  assert.equal(inRange, true, "ใบนี้ต้องขึ้นในรายงานเดือน ก.ค.");
});
