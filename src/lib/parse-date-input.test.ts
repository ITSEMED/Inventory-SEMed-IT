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

test("ขอบเขต 2400: ต่ำกว่านั้นคงเดิม, ตั้งแต่ 2400 ขึ้นไปแปลงเป็น ค.ศ.", () => {
  assert.equal(parseDateInput("2200-06-15")?.getUTCFullYear(), 2200);
  assert.equal(parseDateInput("2543-06-15")?.getUTCFullYear(), 2543 - 543); // 2000
});

// 2400 พอดีเป็นจุดที่การแปลง พ.ศ. ให้ผลไร้เหตุผล (2400-543 = 1857) — เดิมยอมรับค่านี้
// ตอนนี้ตกด่านปีเก่าเกินจริงแทน ซึ่งตรงความจริงกว่า: ไม่ว่าตีความเป็น พ.ศ. หรือ ค.ศ.
// ปี 2400/1857 ก็ไม่ใช่วันที่ของอุปกรณ์ไอทีทั้งคู่
test("2400 (แปลงแล้วได้ 1857) ตกด่านปีเก่าเกินจริง → null", () => {
  assert.equal(parseDateInput("2400-06-15"), null);
});

test("ปีเก่าเกินจริง → null (เคสจริง: พิมพ์ 2024 ลงช่องวันที่ Excel แปลงเป็น 1905-07-16)", () => {
  assert.equal(parseDateInput("1905-07-16"), null);
  assert.equal(parseDateInput(new Date(Date.UTC(1905, 6, 16))), null);
});

test("ขอบเขตปีเก่าสุด: 1989 ตก, 1990 ผ่าน", () => {
  assert.equal(parseDateInput("1989-12-31"), null);
  assert.equal(parseDateInput("1990-01-01")?.getUTCFullYear(), 1990);
});
