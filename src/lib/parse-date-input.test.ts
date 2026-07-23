import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDateInput } from "./utils";

test("ค.ศ. ปกติ คงเดิม", () => {
  const d = parseDateInput("2028-02-13");
  assert.equal(d?.getUTCFullYear(), 2028);
  assert.equal(d?.toISOString().slice(0, 10), "2028-02-13");
});

test("พ.ศ. (≥2400) แปลงเป็น ค.ศ. (ลบ 543)", () => {
  const d = parseDateInput("2571-02-13");
  assert.equal(d?.getUTCFullYear(), 2028);
  assert.equal(d?.toISOString().slice(0, 10), "2028-02-13");
});

test("timezone ไม่เลื่อนวัน", () => {
  assert.equal(parseDateInput("2028-01-01")?.toISOString().slice(0, 10), "2028-01-01");
  assert.equal(parseDateInput("2028-12-31")?.toISOString().slice(0, 10), "2028-12-31");
});

test("ค่าว่าง/ null / undefined → null", () => {
  assert.equal(parseDateInput(""), null);
  assert.equal(parseDateInput(null), null);
  assert.equal(parseDateInput(undefined), null);
});

test("string parse ไม่ได้ → null", () => {
  assert.equal(parseDateInput("ไม่ใช่วันที่"), null);
});

test("รับ Date instance (พ.ศ.) ได้", () => {
  const d = parseDateInput(new Date(Date.UTC(2571, 1, 13)));
  assert.equal(d?.getUTCFullYear(), 2028);
});

test("ขอบเขต 2400: 2200 คงเดิม, 2400 แปลง", () => {
  assert.equal(parseDateInput("2200-06-15")?.getUTCFullYear(), 2200);
  assert.equal(parseDateInput("2400-06-15")?.getUTCFullYear(), 2400 - 543);
});
