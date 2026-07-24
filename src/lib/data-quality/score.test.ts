import { test } from "node:test";
import assert from "node:assert/strict";
import { computeHealthScore, scoreBand } from "./score";

test("ไม่มี issue → 100", () => {
  assert.equal(
    computeHealthScore({ issuesBySeverity: { critical: 0, warning: 0, info: 0 }, assetBase: 100, ruleSeverities: ["critical", "warning", "info"] }),
    100
  );
});

test("assetBase 0 → 100 (กันหารศูนย์)", () => {
  assert.equal(
    computeHealthScore({ issuesBySeverity: { critical: 5, warning: 5, info: 5 }, assetBase: 0, ruleSeverities: ["critical"] }),
    100
  );
});

test("ถ่วงน้ำหนัก critical หนักกว่า info", () => {
  const base = { assetBase: 100, ruleSeverities: ["critical", "warning", "info"] as const };
  const crit = computeHealthScore({ ...base, issuesBySeverity: { critical: 5, warning: 0, info: 0 } });
  const info = computeHealthScore({ ...base, issuesBySeverity: { critical: 0, warning: 0, info: 5 } });
  assert.ok(crit < info, "critical ต้องดึงคะแนนลงมากกว่า info");
});

test("weighted เกิน denom → clamp ที่ 0", () => {
  assert.equal(
    computeHealthScore({ issuesBySeverity: { critical: 1000, warning: 0, info: 0 }, assetBase: 1, ruleSeverities: ["info"] }),
    0
  );
});

test("scoreBand", () => {
  assert.equal(scoreBand(95), "good");
  assert.equal(scoreBand(90), "good");
  assert.equal(scoreBand(80), "warn");
  assert.equal(scoreBand(70), "warn");
  assert.equal(scoreBand(69), "bad");
});
