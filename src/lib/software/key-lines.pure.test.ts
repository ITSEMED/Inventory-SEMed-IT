import { test } from "node:test";
import assert from "node:assert/strict";
import { parseKeyLines } from "./key-lines.pure";

test("บรรทัดละคีย์อย่างเดียว = คีย์ว่าง", () => {
  assert.deepEqual(parseKeyLines("AAAAA-11111\r\n\nBBBBB-22222\n"), [
    { key: "AAAAA-11111", ref: null },
    { key: "BBBBB-22222", ref: null },
  ]);
});

test("คีย์ Tab เครื่อง (วางจาก Excel) และคั่นด้วยจุลภาค", () => {
  assert.deepEqual(parseKeyLines("AAAAA-11111\tPC-11-01\nBBBBB-22222, 11101002"), [
    { key: "AAAAA-11111", ref: "PC-11-01" },
    { key: "BBBBB-22222", ref: "11101002" },
  ]);
});

test("ช่องว่างไม่ใช่ตัวคั่น และคอลัมน์ว่างตรงกลางถูกข้าม", () => {
  assert.deepEqual(parseKeyLines("Free windows & Office\nAAAAA\t\tPC-1"), [
    { key: "Free windows & Office", ref: null },
    { key: "AAAAA", ref: "PC-1" },
  ]);
});

test("คีย์ซ้ำในชุดเดียวเก็บอันแรก", () => {
  assert.deepEqual(parseKeyLines("AAAAA\tPC-1\nAAAAA\tPC-2"), [{ key: "AAAAA", ref: "PC-1" }]);
});
