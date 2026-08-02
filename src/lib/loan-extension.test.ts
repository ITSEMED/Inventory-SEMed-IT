import { test } from "node:test";
import assert from "node:assert/strict";
import { validateExtension, MAX_EXTENSION_DAYS } from "./loan-extension";

const d = (s: string) => new Date(s + "T00:00:00");
const ok = { status: "picked_up" as const, currentEnd: d("2026-08-02"), reason: "งานยังไม่เสร็จ" };

test("เคสที่ผู้ใช้ยกมา: ยืม 1–2 ส.ค. งานไม่เสร็จ ขอต่อถึง 5 ส.ค.", () => {
  assert.deepEqual(validateExtension({ ...ok, newEnd: d("2026-08-05") }), { ok: true });
});

test("ต่ออายุได้ทั้งตอนอนุมัติแล้วและตอนถือของอยู่", () => {
  assert.equal(validateExtension({ ...ok, status: "approved", newEnd: d("2026-08-05") }).ok, true);
  assert.equal(validateExtension({ ...ok, status: "picked_up", newEnd: d("2026-08-05") }).ok, true);
});

test("คืนแล้ว/ยกเลิกแล้ว ต่ออายุไม่ได้ — เรื่องจบไปแล้ว", () => {
  for (const status of ["returned", "cancelled"] as const) {
    assert.equal(validateExtension({ ...ok, status, newEnd: d("2026-08-05") }).ok, false, status);
  }
});

test("ใบที่ยังไม่อนุมัติ ให้ไปแก้ช่วงวันที่ในใบเลย ไม่ใช่ต่ออายุ", () => {
  assert.equal(validateExtension({ ...ok, status: "requested", newEnd: d("2026-08-05") }).ok, false);
});

test("วันใหม่ต้องหลังวันเดิมจริง ๆ — เท่าเดิมหรือย้อนหลังไม่ใช่การต่ออายุ", () => {
  assert.equal(validateExtension({ ...ok, newEnd: d("2026-08-02") }).ok, false);
  assert.equal(validateExtension({ ...ok, newEnd: d("2026-08-01") }).ok, false);
});

test("ต่ออายุใบที่เลยกำหนดไปแล้วได้ (นั่นคือกรณีที่ต้องใช้บ่อยที่สุด)", () => {
  assert.equal(validateExtension({ ...ok, currentEnd: d("2026-08-02"), newEnd: d("2026-08-20") }).ok, true);
});

test(`ต่อได้ครั้งละไม่เกิน ${MAX_EXTENSION_DAYS} วัน — กัน typo ปี พ.ศ. กลายเป็นยืม 500 ปี`, () => {
  assert.equal(validateExtension({ ...ok, newEnd: d("2026-10-30") }).ok, true);
  assert.equal(validateExtension({ ...ok, newEnd: d("2027-08-02") }).ok, false);
  assert.equal(validateExtension({ ...ok, newEnd: d("2569-08-02") }).ok, false);
});

test("ต้องกรอกเหตุผล — ใบยืมเป็นหลักฐาน ต่ออายุเงียบ ๆ ไม่ได้", () => {
  assert.equal(validateExtension({ ...ok, reason: "   ", newEnd: d("2026-08-05") }).ok, false);
});

test("วันที่ไม่ถูกต้องต้องถูกปฏิเสธ ไม่ใช่เขียน Invalid Date ลงฐานข้อมูล", () => {
  assert.equal(validateExtension({ ...ok, newEnd: new Date("ไม่ใช่วันที่") }).ok, false);
});
