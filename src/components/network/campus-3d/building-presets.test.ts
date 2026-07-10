import { test } from "node:test";
import assert from "node:assert/strict";
import { footFor } from "./building-presets";

test("block = กล่องเต็ม W×H ส่วนเดียว", () => {
  const f = footFor("block", 20, 10);
  assert.equal(f.length, 1);
  assert.equal(f[0].w, 20);
  assert.equal(f[0].d, 10);
});

test("shape ไม่รู้จัก → block (fallback)", () => {
  assert.deepEqual(footFor("???", 20, 10), footFor("block", 20, 10));
  assert.deepEqual(footFor(null, 20, 10), footFor("block", 20, 10));
});

test("tower ฐานแคบกว่ากรอบ", () => {
  const f = footFor("tower", 20, 10);
  assert.equal(f.length, 1);
  assert.ok(f[0].w < 20 && f[0].d < 10);
});

test("long ยาวตามแกน X ตื้นตามแกน Z", () => {
  const f = footFor("long", 30, 10);
  assert.equal(f[0].w, 30);
  assert.ok(f[0].d < 10);
});

test("จำนวนส่วน: L=2, U=3, T=2, house=1", () => {
  assert.equal(footFor("L", 20, 10).length, 2);
  assert.equal(footFor("U", 20, 10).length, 3);
  assert.equal(footFor("T", 20, 10).length, 2);
  assert.equal(footFor("house", 20, 10).length, 1);
});

test("W/H ที่ไม่ถูกต้อง (<=0) ใช้ค่า default 26×15", () => {
  const f = footFor("block", 0, 0);
  assert.equal(f[0].w, 26);
  assert.equal(f[0].d, 15);
});
