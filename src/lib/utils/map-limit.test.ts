import { test } from "node:test";
import assert from "node:assert/strict";
import { mapLimit } from "./map-limit";

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("mapLimit: ผลเรียงตามลำดับ input แม้ตัวหลังเสร็จก่อน", async () => {
  const out = await mapLimit([30, 5, 20, 1], 2, async (ms, i) => { await tick(ms); return i * 10; });
  assert.deepEqual(out, [0, 10, 20, 30]);
});

test("mapLimit: รันพร้อมกันไม่เกิน limit", async () => {
  let running = 0, peak = 0;
  await mapLimit(Array.from({ length: 12 }, (_, i) => i), 4, async () => {
    running++; peak = Math.max(peak, running);
    await tick(2);
    running--;
  });
  assert.equal(peak, 4);
});

test("mapLimit: รายการว่าง และ limit ผิดรูปยังทำงาน", async () => {
  assert.deepEqual(await mapLimit([], 4, async (x: number) => x), []);
  assert.deepEqual(await mapLimit([1, 2, 3], 0, async (x) => x * 2), [2, 4, 6]);
});
