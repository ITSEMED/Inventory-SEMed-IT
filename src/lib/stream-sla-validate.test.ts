import test from "node:test";
import assert from "node:assert/strict";
import { validateStreamSlaInput } from "./stream-sla";

const g = (values: Record<string, number | null | undefined>) => [{ label: "ตอบรับ", values }];

test("ช่องว่างผ่าน / ค่าถูกต้องผ่าน", () => {
  assert.equal(validateStreamSlaInput(g({})), null);
  assert.equal(validateStreamSlaInput(g({ high: 30, medium: undefined, low: null })), null);
  assert.equal(validateStreamSlaInput(g({ high: 43200 })), null);
});
test("0 / ทศนิยม / ติดลบ / เกินเพดาน ไม่ผ่าน", () => {
  for (const v of [0, -5, 1.5, 43201, 99999999, NaN]) assert.match(validateStreamSlaInput(g({ high: v })) ?? "", /ต้องเป็นจำนวนเต็ม 1–/);
});
test("ข้อความบอกว่าช่องไหน", () => {
  assert.match(validateStreamSlaInput(g({ low: 0 })) ?? "", /ตอบรับ \(ต่ำ\)/);
});
