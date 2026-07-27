import { test } from "node:test";
import assert from "node:assert/strict";
import { throttleSlowAlert } from "./alert-throttle";

test("throttleSlowAlert: ≤7 วัน ส่งเสมอ (สัปดาห์สุดท้าย)", () => {
  const items = [{ days: 7 }, { days: 3 }, { days: 0 }];
  assert.equal(throttleSlowAlert(items).length, 3);
});

test("throttleSlowAlert: หารด้วย 7 ลงตัว (เช็คพอยต์รายสัปดาห์) ส่ง", () => {
  const items = [{ days: 14 }, { days: 21 }, { days: 84 }];
  assert.equal(throttleSlowAlert(items).length, 3);
});

test("throttleSlowAlert: เกิน 7 วันและไม่ลงตัว ไม่ส่ง (กัน noise)", () => {
  const items = [{ days: 8 }, { days: 45 }, { days: 89 }];
  assert.equal(throttleSlowAlert(items).length, 0);
});

test("throttleSlowAlert: ไม่มี days (null) ส่งเสมอ กันตกหล่น", () => {
  const items = [{ days: null }, { days: undefined }];
  assert.equal(throttleSlowAlert(items).length, 2);
});

test("throttleSlowAlert: ผสมกัน กรองเฉพาะที่ไม่เข้าเงื่อนไข", () => {
  const items = [{ days: 84 }, { days: 45 }, { days: 7 }, { days: 3 }];
  const result = throttleSlowAlert(items);
  assert.deepEqual(result.map((r) => r.days), [84, 7, 3]);
});
