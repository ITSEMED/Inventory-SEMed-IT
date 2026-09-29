import { test } from "node:test";
import assert from "node:assert/strict";
import { splitCodeAtHyphens } from "./pdf-fonts";

const ZWNBSP = "\uFEFF";

test("เลขที่เอกสารตัดบรรทัดได้หลังขีด (คั่นด้วย ZWNBSP ไม่เติมขีดเพิ่ม)", () => {
  assert.deepEqual(splitCodeAtHyphens("RQ-20260929-0001"), ["RQ-", ZWNBSP, "20260929-", ZWNBSP, "0001"]);
});

test("ตัวเลขติดลบ/คำที่ไม่มีขีดระหว่างตัวอักษร ไม่ถูกซอย", () => {
  assert.deepEqual(splitCodeAtHyphens("-12"), ["-12"]);
  assert.deepEqual(splitCodeAtHyphens("(-12%)"), ["(-12%)"]);
  assert.deepEqual(splitCodeAtHyphens("65790"), ["65790"]);
  assert.deepEqual(splitCodeAtHyphens("abc-"), ["abc-"]);
});
