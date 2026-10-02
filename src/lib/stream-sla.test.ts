import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeStreamSla } from "./stream-sla";

const base = { slaResolveMinutes: { high: 240, medium: 1440, low: 4320 }, slaRespondMinutes: { high: 60, medium: 240, low: 480 }, slaDefaultMinutes: 1440 };

test("mergeStreamSla: ไม่มี stream = ค่ากลางตรง ๆ (ไม่คูณ 60 อีก)", () => {
  const s = mergeStreamSla(null, base);
  assert.deepEqual(s.resolveMinutes, base.slaResolveMinutes);
  assert.deepEqual(s.respondMinutes, base.slaRespondMinutes);
  assert.equal(s.defaultMinutes, 1440);
});

test("mergeStreamSla: ค่าของ stream ทับเฉพาะระดับที่ตั้ง ที่เหลือสืบทอดค่ากลาง", () => {
  const s = mergeStreamSla({ slaResolveMinutes: null, slaRespondMinutes: { high: 30 }, slaDefaultMinutes: null }, base);
  assert.equal(s.respondMinutes.high, 30);
  assert.equal(s.respondMinutes.medium, 240);
  assert.deepEqual(s.resolveMinutes, base.slaResolveMinutes);
});
