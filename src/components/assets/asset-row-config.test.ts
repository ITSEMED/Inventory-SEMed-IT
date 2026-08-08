import { test } from "node:test";
import assert from "node:assert/strict";
import { CODE_TO_ROW_VARIANT, ROW_CONFIG } from "./asset-row-config";

/**
 * แผนที่ code → variant เป็นตัวเดียวที่ทำให้การ์ด "อุปกรณ์ที่ผูกกัน" หยิบชิปของหมวดมาใช้ได้
 * ถ้ามีหมวดใหม่แล้วลืมใส่ที่นี่ การ์ดจะเงียบ ๆ ตกไปใช้ generic โดยไม่มีอะไรเตือน
 */
const CODES = Array.from({ length: 15 }, (_, i) => String(i + 1).padStart(2, "0"));

test("ครอบคลุมรหัสหมวด 01-15 ครบ", () => {
  assert.deepEqual(Object.keys(CODE_TO_ROW_VARIANT).sort(), CODES);
});

test("ทุก variant ที่ map ไปมีอยู่จริงใน ROW_CONFIG", () => {
  for (const code of CODES) {
    assert.ok(ROW_CONFIG[CODE_TO_ROW_VARIANT[code]], `code ${code} ชี้ไป variant ที่ไม่มีใน ROW_CONFIG`);
  }
});

test("หมวดที่มีชิปเฉพาะตัวไม่ถูก map ไป generic", () => {
  assert.equal(CODE_TO_ROW_VARIANT["01"], "computer");
  assert.equal(CODE_TO_ROW_VARIANT["05"], "ups");
  assert.equal(CODE_TO_ROW_VARIANT["07"], "tablet");
  assert.equal(CODE_TO_ROW_VARIANT["09"], "mobile");
  assert.equal(CODE_TO_ROW_VARIANT["13"], "network");
});
