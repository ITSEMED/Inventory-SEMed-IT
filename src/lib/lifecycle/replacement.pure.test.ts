import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_REPLACEMENT_CONFIG, parseReplacementConfig, priceKey, resolveStandardPrice, scoreReplacement, bucketOf,
} from "./replacement.pure";

const W = DEFAULT_REPLACEMENT_CONFIG.weights;
const CUT = DEFAULT_REPLACEMENT_CONFIG.cut;
const TODAY = "2026-10-27";
const base = { ageYears: 1, lifeYears: 5, warrantyEndISO: null, todayISO: TODAY, repairCost: 0, priceBase: 20000, diskBad: false, weights: W };

test("ค่าเริ่มต้นตามสเปก: น้ำหนัก 60/15/20/15 · เกณฑ์ 60/40 · ไม่นับ 03/04/15", () => {
  assert.deepEqual(W, { age: 60, warranty: 15, repair: 20, disk: 15 });
  assert.deepEqual(CUT, { replace: 60, watch: 40 });
  for (const c of ["03", "04", "15"]) assert.ok(!DEFAULT_REPLACEMENT_CONFIG.include.includes(c));
  for (const c of ["01", "02", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14"]) assert.ok(DEFAULT_REPLACEMENT_CONFIG.include.includes(c));
  assert.deepEqual(DEFAULT_REPLACEMENT_CONFIG.warrantyYears, { "01": 3, "02": 3, "05": 2, "06": 1, "07": 1, "08": 1, "09": 1, "10": 1, "11": 3, "12": 2, "13": 3, "14": 1 });
});

test("ครบอายุ + หมดประกัน = 65 → ควรเปลี่ยน", () => {
  const r = scoreReplacement({ ...base, ageYears: 5, warrantyEndISO: "2024-01-01" });
  assert.equal(r.score, 65);
  assert.equal(bucketOf(r.score, CUT), "replace");
});

test("อายุ 4 จาก 5 + หมดประกัน = 55 → เฝ้าดู", () => {
  const r = scoreReplacement({ ...base, ageYears: 4, warrantyEndISO: "2024-01-01" });
  assert.equal(r.score, 55);
  assert.equal(bucketOf(r.score, CUT), "watch");
});

test("เกินอายุ 20% ไม่มีข้อมูลประกัน = 60 → ควรเปลี่ยน", () => {
  const r = scoreReplacement({ ...base, ageYears: 6 });
  assert.equal(r.score, 60);
  assert.equal(bucketOf(r.score, CUT), "replace");
});

test("ทุกข้อเต็ม → เพดาน 100", () => {
  assert.equal(scoreReplacement({ ...base, ageYears: 20, warrantyEndISO: "2020-01-01", repairCost: 50000, diskBad: true }).score, 100);
});

test("ค่าซ่อม 2,250 จากราคา 23,900 → +6", () => {
  const r = scoreReplacement({ ...base, ageYears: 0, repairCost: 2250, priceBase: 23900 });
  assert.equal(r.score, 6);
  assert.deepEqual(r.reasons, [{ text: "ค่าซ่อมจริงสะสม ฿2,250 (9% ของราคา)", strong: false }]);
});

test("ค่าซ่อม 9,000 จากราคา 20,000 (≥30%) → +20 เต็ม", () => {
  assert.equal(scoreReplacement({ ...base, ageYears: 0, repairCost: 9000 }).score, 20);
});

test("มีค่าซ่อมแต่ไม่มีราคาเลย → ครึ่งน้ำหนัก (+10)", () => {
  const r = scoreReplacement({ ...base, ageYears: 0, repairCost: 500, priceBase: 0 });
  assert.equal(r.score, 10);
  assert.deepEqual(r.reasons, [{ text: "ค่าซ่อมจริงสะสม ฿500", strong: true }]);
});

test("ไม่ทราบอายุ → score null แม้หมดประกัน · bucket unknown", () => {
  const r = scoreReplacement({ ...base, ageYears: null, warrantyEndISO: "2020-01-01" });
  assert.equal(r.score, null);
  assert.equal(bucketOf(r.score, CUT), "unknown");
});

test("ประกันหมดวันนี้ ยังไม่นับว่าหมด", () => {
  assert.equal(scoreReplacement({ ...base, ageYears: 0, warrantyEndISO: TODAY }).score, 0);
});

test("คะแนนต่ำกว่าเกณฑ์เฝ้าดู → ok", () => {
  assert.equal(bucketOf(39, CUT), "ok");
  assert.equal(bucketOf(40, CUT), "watch");
  assert.equal(bucketOf(60, CUT), "replace");
});

test("เหตุผลครบชุดตามลำดับ", () => {
  const r = scoreReplacement({ ...base, ageYears: 6.3, warrantyEndISO: "2024-01-01", repairCost: 9000, diskBad: true });
  assert.deepEqual(r.reasons, [
    { text: "อายุ ≈6 ปี เกินเกณฑ์ 5 ปี", strong: true },
    { text: "หมดประกันแล้ว", strong: false },
    { text: "ค่าซ่อมจริงสะสม ฿9,000 (45% ของราคา)", strong: true },
    { text: "ดิสก์ไม่ปกติ (Agent)", strong: true },
  ]);
});

test("ใกล้ครบอายุ (≥80% ของเกณฑ์)", () => {
  assert.deepEqual(scoreReplacement({ ...base, ageYears: 4.1 }).reasons, [{ text: "ใกล้ครบอายุ 5 ปี", strong: false }]);
});

test("parseReplacementConfig: JSON พัง/ว่าง → ค่าเริ่มต้น", () => {
  assert.deepEqual(parseReplacementConfig("{bad"), DEFAULT_REPLACEMENT_CONFIG);
  assert.deepEqual(parseReplacementConfig(null), DEFAULT_REPLACEMENT_CONFIG);
});

test("parseReplacementConfig: ตัวเลขติดลบ/ไม่ใช่ตัวเลข ทิ้ง ใช้ค่าเริ่มต้นของช่องนั้น", () => {
  const c = parseReplacementConfig(JSON.stringify({ weights: { age: -1, warranty: "x", repair: 25 } }));
  assert.deepEqual(c.weights, { age: 60, warranty: 15, repair: 25, disk: 15 });
});

test("parseReplacementConfig: ตั้งบางช่อง ช่องอื่นได้ค่าเริ่มต้น", () => {
  const c = parseReplacementConfig(JSON.stringify({ include: ["01"], standardPrice: { "01|PC": 25000, "02": -5 } }));
  assert.deepEqual(c.include, ["01"]);
  assert.deepEqual(c.standardPrice, { "01|PC": 25000 });
  assert.deepEqual(c.cut, CUT);
});

test("priceKey: มีชนิด → หมวด|ชนิด · ไม่มี → หมวด", () => {
  assert.equal(priceKey("01", "PC"), "01|PC");
  assert.equal(priceKey("02", null), "02");
  assert.equal(priceKey("02", " "), "02");
});

test("resolveStandardPrice: ตั้งเอง(ชนิด) → ตั้งเอง(หมวด) → ค่ากลาง(ชนิด) → ค่ากลาง(หมวด) → 0", () => {
  const med = { "01|PC": 23900, "01": 19000 };
  const cfg = (sp: Record<string, number>) => ({ ...DEFAULT_REPLACEMENT_CONFIG, standardPrice: sp });
  assert.equal(resolveStandardPrice(cfg({ "01|PC": 30000, "01": 28000 }), med, "01", "PC"), 30000);
  assert.equal(resolveStandardPrice(cfg({ "01": 28000 }), med, "01", "PC"), 28000);
  assert.equal(resolveStandardPrice(cfg({}), med, "01", "PC"), 23900);
  assert.equal(resolveStandardPrice(cfg({}), med, "01", "AIO"), 19000);
  assert.equal(resolveStandardPrice(cfg({}), med, "07", null), 0);
});
