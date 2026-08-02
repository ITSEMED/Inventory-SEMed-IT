import { test } from "node:test";
import assert from "node:assert/strict";
import { ALERT_CATEGORIES, ALERT_CATEGORY_BY_KEY, categoriesFor, countRedTier } from "./registry";

test("registry: ครบ 17 หมวดและ key ไม่ซ้ำ", () => {
  assert.equal(ALERT_CATEGORIES.length, 17);
  assert.equal(new Set(ALERT_CATEGORIES.map((c) => c.key)).size, 17);
});

test("registry: ทุกหมวดมีข้อความครบ ไม่มีช่องว่างหลุด", () => {
  for (const c of ALERT_CATEGORIES) {
    assert.ok(c.title.trim(), `${c.key}: ไม่มี title`);
    assert.ok(c.digestLabel.trim(), `${c.key}: ไม่มี digestLabel`);
    assert.ok(c.empty.trim(), `${c.key}: ไม่มีข้อความตอนว่าง`);
    assert.ok(c.href.startsWith("/"), `${c.key}: href ต้องเป็น path`);
    assert.ok(c.surfaces.length > 0, `${c.key}: ไม่ได้แสดงที่ไหนเลย`);
  }
});

test("registry: ทุกหมวดต้องอยู่บนกระดาน /alerts — กระดานคือที่รวมที่ครบที่สุด", () => {
  assert.equal(categoriesFor("board").length, 17);
});

test("registry: ทุกหมวดต้องเข้า digest — ไม่งั้นจะมีเรื่องที่ไม่มีใครรู้เลย", () => {
  assert.equal(categoriesFor("digest").length, 17);
});

test("registry: countdown ทุกตัวต้อง throttle digest ส่วน state ต้องไม่ throttle", () => {
  for (const c of ALERT_CATEGORIES) {
    if (c.kind === "countdown") assert.equal(c.throttleDigest, true, `${c.key}: countdown ต้อง throttle ไม่งั้นส่งซ้ำ 90 วันติด`);
    else assert.notEqual(c.throttleDigest, true, `${c.key}: state ต้องเตือนทุกวันจนกว่าจะแก้`);
  }
});

test("registry: countdown ต้องใช้ redRule byDays — ถ้า always เลขแดงจะบวมจากของที่ยังอีกตั้ง 90 วัน", () => {
  for (const c of ALERT_CATEGORIES.filter((x) => x.kind === "countdown")) {
    assert.equal(c.redRule, "byDays", `${c.key}`);
  }
});

test("registry: หมวดเรื้อรังไม่ขึ้นหน้าแรก — กันไม่ให้กลบงานที่ต้องทำวันนี้", () => {
  const chronic = ALERT_CATEGORIES.filter((c) => c.redRule === "never").map((c) => c.key);
  assert.deepEqual(chronic.sort(), ["lowStock", "warrantyExpired"]);
  assert.ok(!ALERT_CATEGORY_BY_KEY.warrantyExpired.surfaces.includes("dashboard"));
  assert.ok(!ALERT_CATEGORY_BY_KEY.warrantyExpired.surfaces.includes("today"));
});

// ── เลขแดงบนกระดิ่ง ──────────────────────────────────────────────────────────

test("countRedTier: นับ state ที่ค้างอยู่ทุกรายการ", () => {
  assert.equal(countRedTier({ overdueRepair: [{}, {}], pmOverdue: [{}] }), 3);
});

test("countRedTier: นับถอยหลังเข้าเลขเฉพาะ ≤30 วัน", () => {
  assert.equal(countRedTier({ warranty: [{ days: 90 }, { days: 45 }, { days: 30 }, { days: 3 }] }), 2);
});

test("countRedTier: หมวดเรื้อรังไม่เข้าเลขแดงเลย แม้จะมีเป็นร้อย", () => {
  const many = Array.from({ length: 229 }, () => ({ days: -100 }));
  assert.equal(countRedTier({ warrantyExpired: many, lowStock: [{}, {}] }), 0,
    "229 เครื่องประกันหมดคือสภาพปกติของฝูงที่มีอายุ ไม่ใช่งานที่ทำวันนี้แล้วจบ");
});

test("countRedTier: หมวดที่ยังไม่มีข้อมูลไม่ทำให้พัง", () => {
  assert.equal(countRedTier({}), 0);
  assert.equal(countRedTier({ sim: undefined }), 0);
});

test("countRedTier: นับถอยหลังที่ไม่ทราบกำหนดไม่เข้าเลขแดง (SIM 0/70 ยังไม่ได้กรอก)", () => {
  assert.equal(countRedTier({ sim: [{ days: null }, { days: undefined }] }), 0);
});
