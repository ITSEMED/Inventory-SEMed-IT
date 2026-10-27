import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_USEFUL_LIFE, parseUsefulLifeConfig, usefulLifeYears } from "./config";

test("DEFAULT มีครบ 15 หมวด (01..15) และเป็นจำนวนบวก", () => {
  for (let i = 1; i <= 15; i++) {
    const code = String(i).padStart(2, "0");
    assert.ok(DEFAULT_USEFUL_LIFE[code] > 0, `missing ${code}`);
  }
});

test("parse: null → {}", () => {
  assert.deepEqual(parseUsefulLifeConfig(null), {});
});

test("parse: JSON ถูกต้อง → เก็บเฉพาะเลขบวก", () => {
  const c = parseUsefulLifeConfig('{"01":6,"05":4,"99":0,"bad":"x"}');
  assert.equal(c["01"], 6);
  assert.equal(c["05"], 4);
  assert.equal(c["99"], undefined); // 0 ไม่เก็บ
  assert.equal(c["bad"], undefined); // ไม่ใช่เลข
});

test("parse: JSON พัง → {} (ไม่ throw)", () => {
  assert.deepEqual(parseUsefulLifeConfig("{not json"), {});
});

test("usefulLifeYears: config ทับ default", () => {
  assert.equal(usefulLifeYears({ "01": 6 }, "01"), 6);
});

test("usefulLifeYears: ไม่มีใน config → default", () => {
  assert.equal(usefulLifeYears({}, "01"), DEFAULT_USEFUL_LIFE["01"]);
});

test("usefulLifeYears: หมวดไม่รู้จัก → fallback 5", () => {
  assert.equal(usefulLifeYears({}, "ZZ"), 5);
});

test("DEFAULT ตามที่ผู้ใช้ตั้ง 2569-10-27: จอ 7 · UPS 5 · มือถือ 4 (หมวดอื่นคงเดิม)", () => {
  assert.equal(DEFAULT_USEFUL_LIFE["02"], 7);
  assert.equal(DEFAULT_USEFUL_LIFE["05"], 5);
  assert.equal(DEFAULT_USEFUL_LIFE["09"], 4);
  assert.equal(DEFAULT_USEFUL_LIFE["01"], 5);
  assert.equal(DEFAULT_USEFUL_LIFE["14"], 5);
});
