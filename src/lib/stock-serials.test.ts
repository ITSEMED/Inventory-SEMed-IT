import { test } from "node:test";
import assert from "node:assert/strict";
import { duplicateSerialIndexes, normalizeIssueSerials, pasteSerials, resizeSerials, SERIAL_MAX_LEN } from "./stock-serials";

test("duplicateSerialIndexes: ซ้ำแบบไม่สนตัวพิมพ์/ช่องว่าง ไม่นับช่องว่าง", () => {
  assert.deepEqual([...duplicateSerialIndexes(["aa1", " AA1 ", "", "", "b"])].sort(), [0, 1]);
  assert.equal(duplicateSerialIndexes(["", "", "x"]).size, 0);
});

test("resizeSerials: เพิ่มช่องว่าง/ตัดท้ายให้เท่าจำนวน", () => {
  assert.deepEqual(resizeSerials(["a"], 3), ["a", "", ""]);
  assert.deepEqual(resizeSerials(["a", "b", "c"], 2), ["a", "b"]);
  assert.deepEqual(resizeSerials(["a"], NaN), []);
});

test("pasteSerials: แยกหลายบรรทัดลงทีละช่อง ไม่ล้นจำนวนช่อง", () => {
  assert.deepEqual(pasteSerials(["", "", ""], 1, "X1\r\nX2\nX3"), ["", "X1", "X2"]);
  assert.deepEqual(pasteSerials(["", ""], 0, "A, B"), ["A", "B"]);
});

test("normalizeIssueSerials: ไม่บังคับ ตัดช่องว่าง", () => {
  assert.deepEqual(normalizeIssueSerials(undefined, 3), { ok: true, serials: [] });
  assert.deepEqual(normalizeIssueSerials([" A ", "", null], 3), { ok: true, serials: ["A"] });
});

test("normalizeIssueSerials: ปฏิเสธซ้ำ เกินจำนวน และยาวเกิน", () => {
  assert.equal(normalizeIssueSerials(["A", "a"], 2).ok, false);
  assert.equal(normalizeIssueSerials(["A", "B", "C"], 2).ok, false);
  assert.equal(normalizeIssueSerials(["x".repeat(SERIAL_MAX_LEN + 1)], 1).ok, false);
});
