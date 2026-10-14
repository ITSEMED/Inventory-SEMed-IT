import { test } from "node:test";
import assert from "node:assert/strict";
import { propTone } from "./props.pure";

test("สีสถานะของอุปกรณ์บนผัง: ใบซ่อมเปิดอยู่เป็นแดงแม้สถานะในทะเบียนยังใช้งาน", () => {
  assert.equal(propTone("active", null, true), "crit");
  assert.equal(propTone("active", 200, true), "crit");
});

test("สีสถานะของอุปกรณ์บนผัง: กติกาเดิมไม่เปลี่ยนเมื่อไม่มีใบซ่อมเปิดอยู่", () => {
  assert.equal(propTone("active", null), "ok");
  assert.equal(propTone("active", 31), "ok");
  assert.equal(propTone("active", 30), "warn");
  assert.equal(propTone("active", 0), "warn");
  assert.equal(propTone("active", -1), "ok", "ประกันหมดแล้วไม่ใช่สถานะใกล้หมด");
  assert.equal(propTone("repair", null), "warn");
  for (const s of ["retired", "lost", "transferred"]) assert.equal(propTone(s, null), "crit");
});
