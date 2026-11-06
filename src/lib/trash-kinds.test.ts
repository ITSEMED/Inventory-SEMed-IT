import { test } from "node:test";
import assert from "node:assert/strict";
import { TRASH_AUTO_PURGE_DEFAULT, autoPurgeDaysLeft, parseAutoPurgeDays, trashAgeBucket } from "./trash-kinds";

test("parseAutoPurgeDays: ไม่มีค่า = ค่าเริ่มต้น 30 วัน · 0 = ปิด · ค่าที่ไม่อยู่ในตัวเลือกไม่ทำให้ลบเร็วขึ้น", () => {
  assert.equal(TRASH_AUTO_PURGE_DEFAULT, 30);
  assert.equal(parseAutoPurgeDays(null), 30);
  assert.equal(parseAutoPurgeDays(undefined), 30);
  assert.equal(parseAutoPurgeDays("0"), 0);
  assert.equal(parseAutoPurgeDays("60"), 60);
  assert.equal(parseAutoPurgeDays("90"), 90);
  assert.equal(parseAutoPurgeDays("1"), 30);
  assert.equal(parseAutoPurgeDays("abc"), 30);
  assert.equal(parseAutoPurgeDays(""), 30);
});

test("trashAgeBucket: ขอบช่วง 30 และ 90 วันอยู่ฝั่งที่ใหม่กว่า", () => {
  assert.equal(trashAgeBucket(0), "new");
  assert.equal(trashAgeBucket(30), "new");
  assert.equal(trashAgeBucket(31), "mid");
  assert.equal(trashAgeBucket(90), "mid");
  assert.equal(trashAgeBucket(91), "old");
});

test("autoPurgeDaysLeft: ปิด = null · เลยกำหนดแล้ว = 0 (รอบถัดไป)", () => {
  assert.equal(autoPurgeDaysLeft(10, 0), null);
  assert.equal(autoPurgeDaysLeft(10, 30), 20);
  assert.equal(autoPurgeDaysLeft(30, 30), 0);
  assert.equal(autoPurgeDaysLeft(45, 30), 0);
});
