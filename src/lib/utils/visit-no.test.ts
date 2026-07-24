import { test } from "node:test";
import assert from "node:assert/strict";
import { nextVisitNo, parseVisitRunning } from "./visit-no";

test("nextVisitNo: ค.ศ. → พ.ศ. + running 4 หลัก", () => {
  assert.equal(nextVisitNo(2026, 0), "MV-2569-0001");
  assert.equal(nextVisitNo(2026, 41), "MV-2569-0042");
});

test("parseVisitRunning: อ่าน running ของปีเดียวกัน", () => {
  assert.equal(parseVisitRunning("MV-2569-0042", 2569), 42);
});

test("parseVisitRunning: ปีไม่ตรง → 0", () => {
  assert.equal(parseVisitRunning("MV-2568-0099", 2569), 0);
  assert.equal(parseVisitRunning("garbage", 2569), 0);
});
