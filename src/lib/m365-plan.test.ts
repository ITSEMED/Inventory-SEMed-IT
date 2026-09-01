import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSkuMapping, resolvePlanFromLicenses, graphUserEmail, matchEmployees,
  findOrphanLicenses, nextUsernameCandidate, generateTempPassword, isMappingConfigured,
  type SkuMapping, type GraphUserLike, type EmployeeLike,
} from "./m365-plan";

const MAPPING: SkuMapping = { "sku-basic": "basic", "sku-std": "standard", "sku-visio": "ignore" };

const gUser = (over: Partial<GraphUserLike> = {}): GraphUserLike => ({
  id: "g1", mail: "somchai@semed.co.th", userPrincipalName: "somchai@semed.co.th",
  accountEnabled: true, assignedLicenses: [{ skuId: "sku-basic" }], ...over,
});
const emp = (over: Partial<EmployeeLike> = {}): EmployeeLike => ({
  id: 1, email: "somchai@semed.co.th", isActive: true, m365Plan: null,
  m365PlanManualOverride: false, fullName: "สมชาย ใจดี", ...over,
});

test("parseSkuMapping: ค่าว่าง/พังต้องคืน object เปล่า ไม่ throw", () => {
  assert.deepEqual(parseSkuMapping(null), {});
  assert.deepEqual(parseSkuMapping(""), {});
  assert.deepEqual(parseSkuMapping("{ไม่ใช่ json"), {});
});

test("parseSkuMapping: ทิ้งค่าที่ไม่ใช่ basic/standard/ignore", () => {
  assert.deepEqual(parseSkuMapping('{"a":"basic","b":"enterprise"}'), { a: "basic" });
});

test("resolvePlanFromLicenses: standard ชนะ basic เสมอเมื่อมีทั้งคู่ (แพงกว่า = ของจริงที่จ่ายอยู่)", () => {
  assert.equal(resolvePlanFromLicenses([{ skuId: "sku-basic" }, { skuId: "sku-std" }], MAPPING), "standard");
});

test("resolvePlanFromLicenses: ไม่มี license ที่ map ไว้เลย → null", () => {
  assert.equal(resolvePlanFromLicenses([{ skuId: "sku-visio" }], MAPPING), null);
  assert.equal(resolvePlanFromLicenses([], MAPPING), null);
  assert.equal(resolvePlanFromLicenses([{ skuId: "ไม่รู้จัก" }], MAPPING), null);
});

test("graphUserEmail: ใช้ mail ก่อน ถ้าว่างค่อย fallback userPrincipalName", () => {
  assert.equal(graphUserEmail(gUser()), "somchai@semed.co.th");
  assert.equal(graphUserEmail(gUser({ mail: null, userPrincipalName: "A@Semed.CO.TH" })), "a@semed.co.th");
});

test("matchEmployees: จับคู่แบบไม่สนตัวพิมพ์ใหญ่เล็ก", () => {
  const r = matchEmployees([emp({ email: "SomChai@Semed.co.th" })], [gUser()], MAPPING);
  assert.equal(r.updates.length, 1);
  assert.equal(r.updates[0].plan, "basic");
  assert.equal(r.unmatched.length, 0);
});

test("matchEmployees: ข้ามคนที่ manualOverride=true (IT แก้มือไว้ ห้าม sync ทับ)", () => {
  const r = matchEmployees([emp({ m365PlanManualOverride: true })], [gUser()], MAPPING);
  assert.equal(r.updates.length, 0);
});

test("matchEmployees: พนักงานไม่มีอีเมล → ไม่จับคู่ ไม่ crash", () => {
  const r = matchEmployees([emp({ email: null })], [gUser()], MAPPING);
  assert.equal(r.updates.length, 0);
  assert.equal(r.unmatched.length, 1);
});

test("matchEmployees: บัญชี M365 ที่มี license แต่หาคนไม่เจอ → เข้า unmatched", () => {
  const r = matchEmployees([], [gUser({ mail: "newbie@semed.co.th" })], MAPPING);
  assert.deepEqual(r.unmatched, [{ mail: "newbie@semed.co.th", plan: "basic" }]);
});

test("matchEmployees: บัญชีที่ปิดอยู่ หรือไม่มี license ที่ map ไว้ ไม่เข้า unmatched (ไม่ใช่ปัญหา)", () => {
  const r = matchEmployees([], [
    gUser({ mail: "disabled@semed.co.th", accountEnabled: false }),
    gUser({ mail: "nolicense@semed.co.th", assignedLicenses: [] }),
  ], MAPPING);
  assert.equal(r.unmatched.length, 0);
});

test("findOrphanLicenses: พ้นสภาพแล้วแต่ยังถือ license = เสียเงินเปล่า", () => {
  const r = findOrphanLicenses([
    emp({ id: 1, isActive: false, m365Plan: "standard" }),
    emp({ id: 2, isActive: false, m365Plan: null }),   // พ้นสภาพแต่ไม่มี license — ปกติ
    emp({ id: 3, isActive: true, m365Plan: "basic" }), // ยังทำงานอยู่ — ปกติ
    emp({ id: 4, isActive: false, m365Plan: "none" }), // ยืนยันแล้วว่าไม่มี — ปกติ
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].employeeId, 1);
});

test("isMappingConfigured: ว่างเปล่า หรือมีแต่ ignore → false (ห้าม sync เขียนทับใครเลย)", () => {
  assert.equal(isMappingConfigured({}), false);
  assert.equal(isMappingConfigured({ "sku-visio": "ignore" }), false);
});

test("isMappingConfigured: จับคู่เป็น basic หรือ standard อย่างน้อย 1 ตัว → true", () => {
  assert.equal(isMappingConfigured({ "sku-basic": "basic" }), true);
  assert.equal(isMappingConfigured({ "sku-visio": "ignore", "sku-std": "standard" }), true);
});

test("nextUsernameCandidate: ครั้งแรกใช้ชื่อเดิม ครั้งถัดไปต่อเลขก่อน @", () => {
  assert.equal(nextUsernameCandidate("somchai@semed.co.th", 0), "somchai@semed.co.th");
  assert.equal(nextUsernameCandidate("somchai@semed.co.th", 1), "somchai1@semed.co.th");
  assert.equal(nextUsernameCandidate("somchai@semed.co.th", 3), "somchai3@semed.co.th");
});

test("generateTempPassword: ผ่านนโยบาย Azure AD ทุกครั้งที่สุ่ม (ยาว ≥16 + ครบ 4 ประเภทอักขระ)", () => {
  for (let i = 0; i < 200; i++) {
    const pw = generateTempPassword();
    assert.ok(pw.length >= 16, `สั้นเกินไป: ${pw}`);
    assert.match(pw, /[a-z]/, `ไม่มีพิมพ์เล็ก: ${pw}`);
    assert.match(pw, /[A-Z]/, `ไม่มีพิมพ์ใหญ่: ${pw}`);
    assert.match(pw, /[0-9]/, `ไม่มีตัวเลข: ${pw}`);
    assert.match(pw, /[!@#$%^&*_\-+=?]/, `ไม่มีอักขระพิเศษ: ${pw}`);
  }
});

test("generateTempPassword: ไม่ซ้ำกันเอง", () => {
  const seen = new Set(Array.from({ length: 100 }, () => generateTempPassword()));
  assert.equal(seen.size, 100);
});
