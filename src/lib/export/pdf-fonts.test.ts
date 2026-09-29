import { test } from "node:test";
import assert from "node:assert/strict";
import { splitCodeAtHyphens } from "./pdf-fonts";

const ZWNBSP = "\uFEFF";

test("เลขที่เอกสารตัดบรรทัดได้หลังขีด (คั่นด้วย ZWNBSP ไม่เติมขีดเพิ่ม)", () => {
  assert.deepEqual(splitCodeAtHyphens("RQ-20260929-0001"), ["RQ-", ZWNBSP, "20260929-", ZWNBSP, "0001"]);
});

test("รุ่นสินค้าคั่นด้วย / ตัดบรรทัดได้หลัง /", () => {
  assert.deepEqual(splitCodeAtHyphens("TTP244/Plus/244PRO"), ["TTP244/", ZWNBSP, "Plus/", ZWNBSP, "244PRO"]);
});

test("อีเมลตัดได้หลัง . และ @", () => {
  assert.deepEqual(splitCodeAtHyphens("a.b@semed.co.th"), ["a.", ZWNBSP, "b@", ZWNBSP, "semed.", ZWNBSP, "co.", ZWNBSP, "th"]);
});

test("ตัวเลขติดลบ/คำที่ไม่มีขีดระหว่างตัวอักษร ไม่ถูกซอย", () => {
  assert.deepEqual(splitCodeAtHyphens("-12"), ["-12"]);
  assert.deepEqual(splitCodeAtHyphens("(-12%)"), ["(-12%)"]);
  assert.deepEqual(splitCodeAtHyphens("65790"), ["65790"]);
  assert.deepEqual(splitCodeAtHyphens("abc-"), ["abc-"]);
  assert.deepEqual(splitCodeAtHyphens("31/10/2568"), ["31/10/2568"]); // วันที่ไม่หัก
  assert.deepEqual(splitCodeAtHyphens("1919094.5"), ["1919094.5"]); // ทศนิยมไม่หัก
});

test("react-pdf textkit ถูกแพตช์ให้ตัดบรรทัดไทยโดยไม่แทรกขีด (scripts/patch-react-pdf-textkit.mjs)", async () => {
  // ถ้าเทสต์นี้แดง: postinstall ไม่ได้รัน หรืออัปเกรด react-pdf แล้วสคริปต์หาบรรทัดไม่เจอ → PDF ทุกใบจะมี "-" ปลอมกลางคำไทย
  const { readFileSync } = await import("node:fs");
  const { createRequire } = await import("node:module");
  const path = await import("node:path");
  const req = createRequire(import.meta.url);
  const file = path.join(path.dirname(req.resolve("@react-pdf/textkit/package.json")), "lib", "textkit.js");
  assert.ok(readFileSync(file, "utf8").includes("semed-thai-linebreak-patch v2"));
});
