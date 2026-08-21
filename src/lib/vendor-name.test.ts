import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeVendorName, levClose, isSimilarVendorName, findSimilarVendorNames, matchVendorByName } from "./vendor-name";

test("normalize ตัดช่องว่าง/ขีด/จุด และลดเป็นตัวพิมพ์เล็ก", () => {
  assert.equal(normalizeVendorName("J.I.B. Computer"), "jibcomputer");
  assert.equal(normalizeVendorName("ADVICE  IT"), "adviceit");
});

test("levClose จับสระเกินมาหนึ่งตัว (เคสจริงในระบบ)", () => {
  assert.equal(levClose("รัชชานนท์", "รััชชานนท์"), true);
});

test("levClose ไม่จับชื่อที่ต่างกันเกินหนึ่งตัว", () => {
  assert.equal(levClose("Advice", "Banana"), false);
});

test("levClose ไม่จับชื่อสั้นกว่า 4 ตัว (สั้นเกินจะเดา)", () => {
  assert.equal(levClose("JIB", "JIP"), false);
});

test("isSimilar จับทั้งแบบ normalize ตรงกัน และแบบพิมพ์ผิดหนึ่งตัว", () => {
  assert.equal(isSimilarVendorName("J I B", "jib"), true);
  assert.equal(isSimilarVendorName("Advice", "Advicee"), true);
  assert.equal(isSimilarVendorName("Advice", "JIB"), false);
});

test("findSimilarVendorNames ติดธงทั้งคู่ที่คล้ายกัน ไม่แตะรายอื่น", () => {
  const flagged = findSimilarVendorNames([
    { id: 1, name: "Advice" },
    { id: 2, name: "Advicee" },
    { id: 3, name: "Banana IT" },
  ]);
  assert.deepEqual([...flagged].sort(), [1, 2]);
});

test("matchVendorByName จับคู่แบบ normalize ตรงเป๊ะ", () => {
  const vendors = [{ id: 5, name: "J.I.B." }, { id: 6, name: "Advice" }];
  assert.deepEqual(matchVendorByName(" jib ", vendors), { id: 5, name: "J.I.B." });
});

test("matchVendorByName คืน null เมื่อไม่เจอ — ไม่เดาแบบ fuzzy", () => {
  const vendors = [{ id: 6, name: "Advice" }];
  assert.equal(matchVendorByName("Advicee", vendors), null);
  assert.equal(matchVendorByName("", vendors), null);
});

test("matchVendorByName คืน null เมื่อกำกวม (ชื่อ normalize ชนกันหลายราย)", () => {
  const vendors = [{ id: 1, name: "J I B" }, { id: 2, name: "JIB" }];
  assert.equal(matchVendorByName("jib", vendors), null);
});
