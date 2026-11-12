import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMonitorPayload } from "./payload";

test("parseMonitorPayload: ทิ้ง id ที่ไม่ได้ส่งไปตรวจ/ซ้ำ · ตัดค่าที่เพี้ยน · ใบรับรองไม่มีวันหมดอายุ = ไม่เอา", () => {
  const r = parseMonitorPayload({
    results: [
      { id: 1, ok: true, ms: 182.4, status: 200, ssl: { notBefore: "2026-09-30T00:00:00Z", notAfter: "2026-12-29T00:00:00Z", issuer: "WE1", subject: "semed.co.th", errors: "None" } },
      { id: 1, ok: false },
      { id: 9, ok: true },
      { id: 2, ok: "yes", ms: -5, error: "x\u0007y".repeat(200), ssl: { notAfter: "garbage" } },
      null,
    ],
  }, new Set([1, 2]));
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.value.length, 2);
  assert.deepEqual([r.value[0].id, r.value[0].ok, r.value[0].ms, r.value[0].status], [1, true, 182, 200]);
  assert.equal(r.value[0].ssl?.issuer, "WE1");
  assert.equal(r.value[1].ok, false);
  assert.equal(r.value[1].ms, 0);
  assert.equal(r.value[1].error?.length, 300);
  assert.equal(r.value[1].ssl, null);
  assert.equal(parseMonitorPayload({ results: "x" }, new Set()).ok, false);
});
