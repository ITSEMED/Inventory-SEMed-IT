import { test } from "node:test";
import assert from "node:assert/strict";
import { planReap } from "./reaper";

const cap = { noOwner: 3 } as const;

test("planReap: เก็บรหัสของรายการที่ยังเตือนอยู่ + ที่ถูกพักไว้", () => {
  const plan = planReap({
    lists: { warranty: [{ ackKey: "warranty:asset:1:b90" }], noOwner: [{ ackKey: "noOwner:asset:2" }] },
    suppressed: [{ category: "warranty", alertKey: "warranty:asset:9:b30" }],
    cap,
  });
  assert.deepEqual(plan.keepKeys.sort(), ["noOwner:asset:2", "warranty:asset:1:b90", "warranty:asset:9:b30"]);
});

test("planReap: หมวดที่ผลลัพธ์ชนเพดาน query ต้องไม่ถูกกวาด — ไม่งั้นลบ ack ของรายการที่โผล่ไม่ถึง", () => {
  const noOwner = [{ ackKey: "a" }, { ackKey: "b" }, { ackKey: "c" }]; // = cap.noOwner
  const plan = planReap({ lists: { noOwner }, suppressed: [], cap });
  assert.deepEqual(plan.skipCategories, ["noOwner"]);
});

test("planReap: หมวดที่ชนเพดานต้องนับรายการที่ถูกพักไว้รวมด้วย", () => {
  // 2 ที่ยังเตือน + 1 ที่ถูกพัก = 3 = เพดาน → ถือว่าอาจถูกตัด
  const plan = planReap({
    lists: { noOwner: [{ ackKey: "a" }, { ackKey: "b" }] },
    suppressed: [{ category: "noOwner", alertKey: "c" }],
    cap,
  });
  assert.deepEqual(plan.skipCategories, ["noOwner"]);
});

test("planReap: ยังไม่ชนเพดาน = กวาดได้ตามปกติ", () => {
  const plan = planReap({ lists: { noOwner: [{ ackKey: "a" }] }, suppressed: [], cap });
  assert.deepEqual(plan.skipCategories, []);
});

test("planReap: รายการที่ยังไม่ได้เติม ackKey ไม่ทำให้ keepKeys มี undefined หลุดไปถึง query", () => {
  const plan = planReap({ lists: { warranty: [{}, { ackKey: "k" }] }, suppressed: [], cap });
  assert.deepEqual(plan.keepKeys, ["k"]);
});
