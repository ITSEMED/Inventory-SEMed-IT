import { test } from "node:test";
import assert from "node:assert/strict";
import { throttleSlowAlert, alertBucket, isRedTier, ESCALATION_DAYS, RED_TIER_DAYS } from "./alert-throttle";

// เกณฑ์ 90/60/30 มาจาก CLAUDE.md business rule 4 ที่เอกสารสัญญาไว้แต่โค้ดเดิมไม่ได้ทำ
// (ของเดิมใช้ days % 7 === 0 ซึ่งส่งที่ 84/77/70… ไม่ตรงกับเลขที่เอกสารบอก)
// ส่วน 14/7/3/1/0 คือช่วงท้ายที่ต้องถี่ขึ้นเพราะเหลือเวลาน้อยลง

test("ESCALATION_DAYS: เรียงมาก→น้อย และจบที่ 0", () => {
  assert.deepEqual([...ESCALATION_DAYS], [90, 60, 30, 14, 7, 3, 1, 0]);
  assert.deepEqual([...ESCALATION_DAYS], [...ESCALATION_DAYS].sort((a, b) => b - a),
    "ต้องเรียงมาก→น้อย ไม่งั้น alertBucket จะคืนช่วงผิด");
});

test("alertBucket: ยังไม่ข้ามเกณฑ์แรก → null", () => {
  assert.equal(alertBucket(91), null);
  assert.equal(alertBucket(365), null);
});

test("alertBucket: ขอบ 90", () => {
  assert.equal(alertBucket(91), null);
  assert.equal(alertBucket(90), 90);
  assert.equal(alertBucket(89), 90, "89 ยังอยู่ในช่วง 90 เพราะยังไม่ถึงเกณฑ์ 60");
});

test("alertBucket: ขอบ 30 — เส้นที่ทำให้ขึ้นเลขแดง", () => {
  assert.equal(alertBucket(31), 60, "31 ยังอยู่ช่วง 60");
  assert.equal(alertBucket(30), 30);
  assert.equal(alertBucket(29), 30);
});

test("alertBucket: ช่วงท้าย 14/7/3/1", () => {
  assert.equal(alertBucket(15), 30);
  assert.equal(alertBucket(14), 14);
  assert.equal(alertBucket(8), 14);
  assert.equal(alertBucket(7), 7);
  assert.equal(alertBucket(4), 7);
  assert.equal(alertBucket(3), 3);
  assert.equal(alertBucket(2), 3);
  assert.equal(alertBucket(1), 1);
});

test("alertBucket: ถึงกำหนด/เลยกำหนด → 0", () => {
  assert.equal(alertBucket(0), 0);
  assert.equal(alertBucket(-1), 0);
  assert.equal(alertBucket(-999), 0, "เลยมานานแค่ไหนก็ยังเป็นช่วง 0 ไม่มีอะไรด่วนกว่า 'เลยแล้ว'");
});

test("alertBucket: ไม่ทราบกำหนด → null ไม่ใช่ 0", () => {
  assert.equal(alertBucket(null), null);
  assert.equal(alertBucket(undefined), null);
});

// ── เลขแดงบนกระดิ่ง ──────────────────────────────────────────────────────────
// ผู้ใช้เลือก ≤30 วัน หลังวัดข้อมูลจริง: หน้าต่าง 30 วันมีประกันใกล้หมดแค่ 4 รายการ
// (90 วัน = 23) เลขแดงจึงยังเล็กพอที่คนจะเชื่อถือ

test("RED_TIER_DAYS: เส้นแดงคือ 30 วัน", () => {
  assert.equal(RED_TIER_DAYS, 30);
});

test("isRedTier: ≤30 ขึ้นแดง มากกว่านั้นเงียบ", () => {
  assert.equal(isRedTier(31), false);
  assert.equal(isRedTier(30), true);
  assert.equal(isRedTier(1), true);
  assert.equal(isRedTier(0), true);
  assert.equal(isRedTier(-5), true, "เลยกำหนดต้องแดงเสมอ");
});

test("isRedTier: ไม่ทราบกำหนด → ไม่แดง (กันเลขบวมจากฟิลด์ที่ยังไม่ได้กรอก)", () => {
  assert.equal(isRedTier(null), false);
  assert.equal(isRedTier(undefined), false);
});

// ── throttleSlowAlert ────────────────────────────────────────────────────────

test("throttleSlowAlert: ส่งเฉพาะวันที่เพิ่งแตะเกณฑ์", () => {
  const items = [{ days: 90 }, { days: 89 }, { days: 60 }, { days: 45 }, { days: 30 }, { days: 14 }, { days: 7 }, { days: 1 }];
  assert.deepEqual(throttleSlowAlert(items).map((i) => i.days), [90, 60, 30, 14, 7, 1],
    "89 กับ 45 อยู่กลางช่วง ไม่ต้องส่งซ้ำ");
});

test("throttleSlowAlert: ถึงกำหนดแล้วส่งทุกวันจนกว่าจะแก้", () => {
  assert.deepEqual(throttleSlowAlert([{ days: 0 }, { days: -1 }, { days: -30 }]).map((i) => i.days), [0, -1, -30]);
});

test("throttleSlowAlert: เกิน 90 วันยังไม่ส่ง", () => {
  assert.equal(throttleSlowAlert([{ days: 91 }, { days: 200 }]).length, 0);
});

test("throttleSlowAlert: ไม่ทราบกำหนด → ส่งเสมอ กันตกหล่น", () => {
  assert.equal(throttleSlowAlert([{ days: null }, { days: undefined }]).length, 2);
});
