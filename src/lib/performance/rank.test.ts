import { test } from "node:test";
import assert from "node:assert/strict";
import { rankLadder, pointsToNextRank } from "./rank";
import { gradeOf } from "./scoring";

test("rankLadder: 4 ขั้นเรียงต่ำ→สูง ตามเกณฑ์จริง", () => {
  const l = rankLadder(0);
  assert.deepEqual(l.map((s) => s.grade), ["DEVELOPING", "STANDARD", "ADVANCE", "MASTER"]);
  assert.deepEqual(l.map((s) => s.range), ["ต่ำกว่า 62", "62–77", "78–89", "90 ขึ้นไป"]);
});

test("rankLadder: ขั้นที่ active ตรงกับ gradeOf ทุกคะแนน 0–100 (ขอบเขตด้วย)", () => {
  for (let t = 0; t <= 100; t++) {
    const active = rankLadder(t).filter((s) => s.active);
    assert.equal(active.length, 1, `คะแนน ${t}`);
    assert.equal(active[0].grade, gradeOf(t), `คะแนน ${t}`);
  }
});

test("rankLadder: ขั้นต่ำกว่าเต็ม ขั้นปัจจุบันเติมบางส่วน ขั้นสูงกว่าว่าง", () => {
  const l = rankLadder(70); // STANDARD 62–77: (70-62)/(78-62) = 0.5
  assert.equal(l[0].fill, 1);
  assert.equal(l[1].fill, 0.5);
  assert.equal(l[2].fill, 0);
  assert.equal(l[3].fill, 0);
});

test("rankLadder: คะแนนเต็ม 100 = ทุกขั้นเต็ม และ MASTER active", () => {
  const l = rankLadder(100);
  assert.ok(l.every((s) => s.fill === 1));
  assert.equal(l[3].active, true);
});

test("pointsToNextRank: ขาดกี่คะแนนถึงขั้นถัดไป", () => {
  assert.deepEqual(pointsToNextRank(76), { grade: "ADVANCE", points: 2 });
  assert.deepEqual(pointsToNextRank(0), { grade: "STANDARD", points: 62 });
  assert.deepEqual(pointsToNextRank(62), { grade: "ADVANCE", points: 16 });
  assert.deepEqual(pointsToNextRank(89), { grade: "MASTER", points: 1 });
});

test("pointsToNextRank: ขั้นสูงสุดแล้ว = null", () => {
  assert.equal(pointsToNextRank(90), null);
  assert.equal(pointsToNextRank(100), null);
});
