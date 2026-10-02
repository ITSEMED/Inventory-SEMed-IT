import test from "node:test";
import assert from "node:assert/strict";
import { fmeaLevel, matrixCounts, matrixLevel, paretoRows, parseScore, rpnOf, validateFmeaDraft } from "./fmea.pure";

const ok = { system: "เครือข่าย", failureMode: "สวิตช์หลักดับ", effect: "ทั้งตึกใช้งานไม่ได้", severity: 9, occurrence: 4, detection: 5 };

test("parseScore: รับเฉพาะจำนวนเต็ม 1–10", () => {
  assert.equal(parseScore(5), 5);
  assert.equal(parseScore("10"), 10);
  for (const bad of [0, 11, 2.5, "", "x", null, undefined, NaN]) assert.equal(parseScore(bad), null);
});

test("rpn + ระดับตามเกณฑ์", () => {
  assert.equal(rpnOf(9, 4, 5), 180);
  assert.equal(fmeaLevel(200, 200), "high");
  assert.equal(fmeaLevel(199, 200), "medium");
  assert.equal(fmeaLevel(100, 200), "medium");
  assert.equal(fmeaLevel(99, 200), "low");
});

test("matrixLevel: ตาม S×O", () => {
  assert.equal(matrixLevel(8, 7), "high");
  assert.equal(matrixLevel(5, 5), "medium");
  assert.equal(matrixLevel(2, 3), "low");
});

test("validate: ครบ = ไม่มี error", () => {
  assert.deepEqual(validateFmeaDraft(ok), {});
});

test("validate: ขาดข้อความ/คะแนนนอกช่วง", () => {
  const e = validateFmeaDraft({ ...ok, system: " ", failureMode: "", effect: "", severity: 11, occurrence: 0, detection: "a" });
  assert.deepEqual(Object.keys(e).sort(), ["detection", "effect", "failureMode", "occurrence", "severity", "system"]);
});

test("validate: ประเมินใหม่ต้องมาคู่ O กับ D", () => {
  assert.ok(validateFmeaDraft({ ...ok, afterOccurrence: 2 }).afterDetection);
  assert.ok(validateFmeaDraft({ ...ok, afterDetection: 2 }).afterOccurrence);
  assert.deepEqual(validateFmeaDraft({ ...ok, afterOccurrence: 2, afterDetection: 3 }), {});
  assert.ok(validateFmeaDraft({ ...ok, afterOccurrence: 12, afterDetection: 3 }).afterOccurrence);
});

test("pareto: เรียงมาก→น้อย และ % สะสมถึง 100", () => {
  const r = paretoRows([{ id: 1, rpn: 100 }, { id: 2, rpn: 300 }, { id: 3, rpn: 100 }]);
  assert.deepEqual(r.map((x) => x.id), [2, 1, 3]);
  assert.equal(r[0].cumulativePct, 60);
  assert.equal(r[2].cumulativePct, 100);
  assert.deepEqual(paretoRows([]), []);
});

test("matrixCounts", () => {
  const m = matrixCounts([{ severity: 8, occurrence: 6 }, { severity: 8, occurrence: 6 }, { severity: 1, occurrence: 1 }]);
  assert.equal(m.get("8-6"), 2);
  assert.equal(m.get("1-1"), 1);
  assert.equal(m.get("9-9"), undefined);
});
