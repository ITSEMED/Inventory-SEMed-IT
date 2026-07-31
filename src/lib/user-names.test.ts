import { test } from "node:test";
import assert from "node:assert/strict";
import { buildNameMap, resolveName } from "./user-names";

test("buildNameMap: firstName+lastName ชนะ", () => {
  const map = buildNameMap([{ email: "a@x.com", firstName: "รัชชานนท์", lastName: "เสือสิงห์", fullName: "ชื่ออื่น" }]);
  assert.equal(map["a@x.com"], "รัชชานนท์ เสือสิงห์");
});

test("buildNameMap: ไม่มี firstName/lastName → fallback fullName", () => {
  const map = buildNameMap([{ email: "a@x.com", fullName: "จิรพงษ์ ยนแสง" }]);
  assert.equal(map["a@x.com"], "จิรพงษ์ ยนแสง");
});

test("buildNameMap: fullName เป็นช่องว่างล้วน → ถือว่าไม่มีชื่อ ไม่ใส่ลง map", () => {
  const map = buildNameMap([{ email: "a@x.com", fullName: "   " }]);
  assert.equal(map["a@x.com"], undefined);
});

test("buildNameMap: ไม่มีอีเมล → ข้าม", () => {
  const map = buildNameMap([{ email: null, fullName: "ไม่ควรเข้า map" }]);
  assert.deepEqual(map, {});
});

test("resolveName: เจอใน map → คืนชื่อ", () => {
  const map = { "a@x.com": "รัชชานนท์ เสือสิงห์" };
  assert.equal(resolveName(map, "a@x.com"), "รัชชานนท์ เสือสิงห์");
});

test("resolveName: ไม่เจอใน map → fallback เป็นอีเมลดิบ", () => {
  const map = { "a@x.com": "รัชชานนท์ เสือสิงห์" };
  assert.equal(resolveName(map, "unknown@x.com"), "unknown@x.com");
});

test("resolveName: email null/undefined → null", () => {
  assert.equal(resolveName({}, null), null);
  assert.equal(resolveName({}, undefined), null);
});
