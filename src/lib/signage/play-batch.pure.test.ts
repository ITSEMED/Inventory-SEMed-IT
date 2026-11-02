import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePlayBatch } from "./play-batch.pure";

const NOW = Date.parse("2026-10-28T03:00:00Z"); // 10:00 ไทย 28 ต.ค.
const ID = "abcdEFGH1234_-xy";
const row = (o: Record<string, unknown> = {}) => ({ day: "2026-10-28", hour: 9, kind: "media", ref: 5, plays: 3, sec: 30, ...o });

test("ชุดถูกต้องผ่าน และรวมคีย์ซ้ำในชุดเดียวกัน", () => {
  const r = validatePlayBatch({ batchId: ID, rows: [row(), row({ plays: 1, sec: 10 }), row({ kind: "idle", ref: 0, plays: 0, sec: 60 })] }, NOW);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.batchId, ID);
  assert.deepEqual(r.rows, [
    { day: "2026-10-28", hour: 9, kind: "media", ref: 5, plays: 4, sec: 40 },
    { day: "2026-10-28", hour: 9, kind: "idle", ref: 0, plays: 0, sec: 60 },
  ]);
});

test("batchId สั้นหรือมีอักขระแปลก → 400", () => {
  assert.deepEqual(validatePlayBatch({ batchId: "short", rows: [row()] }, NOW), { ok: false, status: 400, error: "batchId" });
  const r = validatePlayBatch({ batchId: "abcdEFGH1234 *xy", rows: [row()] }, NOW);
  assert.equal(!r.ok && r.status, 400);
});

test("วันอนาคต +2 → 422 · วันเก่า 36 วันข้ามเฉพาะแถวนั้น · วันพรุ่งนี้ (นาฬิกาเหลื่อม) ผ่าน", () => {
  const fut = validatePlayBatch({ batchId: ID, rows: [row({ day: "2026-10-30" })] }, NOW);
  assert.equal(!fut.ok && fut.status, 422);
  const mixed = validatePlayBatch({ batchId: ID, rows: [row({ day: "2026-09-22" }), row({ day: "2026-10-29" })] }, NOW);
  assert.deepEqual(mixed.ok && mixed.rows.map((r) => r.day), ["2026-10-29"]);
  const allOld = validatePlayBatch({ batchId: ID, rows: [row({ day: "2026-09-22" })] }, NOW);
  assert.deepEqual(allOld.ok && allOld.rows, []); // ทีวีออฟไลน์นาน: ต้องตอบรับไม่งั้นส่งชุดเดิมวนตลอด
  assert.ok(validatePlayBatch({ batchId: ID, rows: [row({ day: "2026-10-29" })] }, NOW).ok);
  assert.ok(validatePlayBatch({ batchId: ID, rows: [row({ day: "2026-09-23" })] }, NOW).ok);
});

test("วันที่ผิดรูปแบบหรือไม่มีจริง → 400", () => {
  const r = validatePlayBatch({ batchId: ID, rows: [row({ day: "2026-02-30" })] }, NOW);
  assert.equal(!r.ok && r.status, 400);
});

test("sec รวมในชั่วโมงเดียวกันเกิน 3900 → 422", () => {
  const r = validatePlayBatch({ batchId: ID, rows: [row({ sec: 2000 }), row({ ref: 6, sec: 2000 })] }, NOW);
  assert.equal(!r.ok && r.status, 422);
});

test("guest/idle ที่ ref ≠ 0 → 400 · kind แปลก → 400 · hour 24 → 400 · sec 0 → 400 · plays เกิน → 400", () => {
  for (const o of [{ kind: "guest", ref: 3 }, { kind: "x" }, { hour: 24 }, { sec: 0, plays: 0 }, { plays: 5001 }, { ref: -1 }]) {
    const r = validatePlayBatch({ batchId: ID, rows: [row(o)] }, NOW);
    assert.equal(!r.ok && r.status, 400, JSON.stringify(o));
  }
});

test("แถว 2,001 แถว → 400 · แถวว่าง → 400", () => {
  const many = Array.from({ length: 2001 }, (_, i) => row({ ref: i + 1, sec: 1 }));
  assert.equal((validatePlayBatch({ batchId: ID, rows: many }, NOW) as { status?: number }).status, 400);
  assert.equal((validatePlayBatch({ batchId: ID, rows: [] }, NOW) as { status?: number }).status, 400);
});

test("body ไม่ใช่ object → 400", () => {
  for (const b of [null, "x", 1, []]) assert.equal((validatePlayBatch(b, NOW) as { status?: number }).status, 400);
});

import { addPlay, addSpan, tallyRows } from "./play-tally.pure";
import { PLAY_BATCH_KEEP_DAYS, PLAY_MAX_AGE_DAYS } from "./play-batch.pure";

test("ไปกลับ: สิ่งที่ทีวีส่ง (tallyRows) ต้องผ่านการตรวจของเซิร์ฟเวอร์เสมอ — รวมแถวที่เล่นจบแต่วินาทีปัดเป็น 0", () => {
  const at = Date.parse("2026-10-28T02:59:59.700Z"); // 09:59:59.7 ไทย
  let t = addSpan({}, "media", 3, at, at + 300); // 0.3 วิ
  t = addPlay(t, "media", 3, at + 300);
  t = addSpan(t, "media", 4, at + 300, at + 15_300);
  const r = validatePlayBatch({ batchId: ID, rows: tallyRows(t) }, NOW);
  assert.ok(r.ok, JSON.stringify(r));
});

test("แถวที่ทั้ง plays และ sec เป็น 0 → 400 · plays > 0 กับ sec 0 ผ่าน", () => {
  assert.equal((validatePlayBatch({ batchId: ID, rows: [row({ plays: 0, sec: 0 })] }, NOW) as { status?: number }).status, 400);
  assert.ok(validatePlayBatch({ batchId: ID, rows: [row({ plays: 1, sec: 0 })] }, NOW).ok);
});

test("ชุดกันส่งซ้ำเก็บนานกว่าช่วงที่รับยอด (ส่งชุดเดิมหลังออฟไลน์นานต้องไม่นับซ้ำ)", () => {
  assert.ok(PLAY_BATCH_KEEP_DAYS > PLAY_MAX_AGE_DAYS);
});
