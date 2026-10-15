import { test } from "node:test";
import assert from "node:assert/strict";
import { isRated, topSkill } from "./summary";

const SKILLS = [{ id: 1, label: "Network" }, { id: 2, label: "Coding" }, { id: 3, label: "Graphic" }];

test("isRated: ไม่มีระดับ หรือระดับเป็น 0 ทั้งหมด = ยังไม่ประเมิน", () => {
  assert.equal(isRated({}, SKILLS), false);
  assert.equal(isRated({ 1: 0, 2: 0 }, SKILLS), false);
  assert.equal(isRated({ 1: 0, 3: 2 }, SKILLS), true);
});

test("isRated: ระดับของทักษะที่ถูกลบไปแล้ว (ไม่อยู่ในรายการ) ไม่นับ", () => {
  assert.equal(isRated({ 99: 5 }, SKILLS), false);
});

test("topSkill: เอาระดับสูงสุด เสมอกันได้ตัวที่อยู่ก่อน", () => {
  assert.deepEqual(topSkill({ 1: 4, 2: 4, 3: 1 }, SKILLS), { label: "Network", level: 4 });
  assert.deepEqual(topSkill({ 1: 1, 2: 5 }, SKILLS), { label: "Coding", level: 5 });
});

test("topSkill: ยังไม่ประเมิน = null", () => {
  assert.equal(topSkill({}, SKILLS), null);
  assert.equal(topSkill({ 1: 0 }, SKILLS), null);
});
