import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SHOT_MAX_BYTES, parseCaptureResult, shotDue, shotJitterSec, shotPathFor, shotRequest, shotView, shouldShootOnRequest, thaiHourKey, validateShotBody,
} from "./shot.pure";

const H = { open: "08:30", close: "18:00", days: [0, 1, 2, 3, 4, 5, 6] };
const T = (s: string) => new Date(`2026-10-28T${s}+07:00`);
const none = new Set<string>();

test("thaiHourKey: ชั่วโมงไทย ไม่ใช่ UTC (ช่วงเช้ามืดยังเป็นวันเดียวกัน)", () => {
  assert.equal(thaiHourKey(T("00:30:00")), "2026-10-28T00");
  assert.equal(thaiHourKey(T("23:59:00")), "2026-10-28T23");
});

test("shotJitterSec: กระจาย 0–119 วินาทีตามจอ", () => {
  assert.equal(shotJitterSec(1), 37);
  for (let i = 1; i < 300; i++) assert.ok(shotJitterSec(i) >= 0 && shotJitterSec(i) < 120);
});

test("shotDue: รอบแรกของวันคือเวลาเปิด + หน่วง · ต้นชั่วโมงถัดไป + หน่วง · ไม่ถ่ายซ้ำ · นอกเวลาไม่ถ่าย", () => {
  const d = (s: string, last: string | null = null, h = H) => shotDue({ now: T(s), hours: h, lastHourKey: last, screenId: 1 });
  assert.equal(d("08:30:10"), null);
  assert.equal(d("08:30:40"), "2026-10-28T08");
  assert.equal(d("09:00:20"), null);
  assert.equal(d("09:00:40"), "2026-10-28T09");
  assert.equal(d("09:00:40", "2026-10-28T09"), null);
  assert.equal(d("18:00:40"), null);
  assert.equal(d("07:59:00"), null);
  assert.equal(d("10:00:40", null, { ...H, days: [1] }), null); // 28 ต.ค. 2026 = วันพุธ
});

test("shouldShootOnRequest: แบบเดียวกับคำสั่งรีโหลด", () => {
  assert.equal(shouldShootOnRequest(null, null), false);
  assert.equal(shouldShootOnRequest("a", "a"), false);
  assert.equal(shouldShootOnRequest("b", "a"), true);
});

test("shotPathFor: ชื่อใหม่ทุกครั้ง (กัน CDN แคชภาพเก่า)", () => {
  assert.notEqual(shotPathFor(3, 1000), shotPathFor(3, 2000));
  assert.ok(shotPathFor(3, 1000).startsWith("signage/shots/3-"));
});

test("shotView: ผ่อน 5 นาทีต้นรอบ · ขาดรอบ · not_visible · รองรับไม่ได้ · นอกเวลา · วันหยุด", () => {
  const v = (now: string, shotAt: string | null, shotStatus: "ok" | "not_visible" | "error" | null, extra = {}) =>
    shotView({ capable: true, shotAt: shotAt ? T(shotAt).toISOString() : null, shotStatus, hours: H, holidays: none, now: T(now), ...extra });
  assert.equal(v("08:33:00", null, null).kind, "none");
  assert.equal(v("08:36:00", null, null).kind, "missed");
  assert.equal(v("09:04:00", "08:31:00", "ok").kind, "ok");
  const m = v("09:06:00", "08:31:00", "ok");
  assert.equal(m.kind, "missed");
  assert.equal(m.at, T("08:31:00").toISOString());
  assert.equal(v("09:10:00", "09:01:00", "not_visible").kind, "not_visible");
  assert.equal(v("09:10:00", "09:01:00", "error").kind, "missed");
  assert.equal(v("09:10:00", "09:01:00", "ok", { capable: false }).kind, "unsupported");
  assert.equal(v("20:00:00", "17:01:00", "ok").kind, "ok");
  assert.equal(v("09:10:00", "08:31:00", "ok", { holidays: new Set(["2026-10-28"]) }).kind, "ok");
});

test("validateShotBody: magic bytes ขนาด และสถานะ", () => {
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  const enc = (o: unknown) => new TextEncoder().encode(typeof o === "string" ? o : JSON.stringify(o));
  assert.deepEqual(validateShotBody("image/jpeg", jpg), { ok: true, status: "ok", bytes: jpg });
  assert.deepEqual(validateShotBody("image/jpeg", new Uint8Array([0x89, 0x50, 0x4e])), { ok: false, httpStatus: 422 });
  const big = new Uint8Array(SHOT_MAX_BYTES + 1); big.set([0xff, 0xd8, 0xff]);
  assert.deepEqual(validateShotBody("image/jpeg", big), { ok: false, httpStatus: 413 });
  assert.deepEqual(validateShotBody("application/json", enc({ status: "not_visible" })), { ok: true, status: "not_visible" });
  assert.deepEqual(validateShotBody("application/json", enc({ status: "ok" })), { ok: false, httpStatus: 422 });
  assert.deepEqual(validateShotBody("application/json", enc("{เสีย")), { ok: false, httpStatus: 400 });
  assert.deepEqual(validateShotBody("text/plain", jpg), { ok: false, httpStatus: 400 });
});

test("round-trip: ทุกค่าที่แอปส่งผ่านฝั่งรับจริงและเข้าหน้าจอได้", () => {
  const b64 = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10));
  const cases: [unknown, string][] = [
    [`data:image/jpeg;base64,${b64}`, "ok"], ["not_visible", "not_visible"], ["error:IllegalArgumentException", "error"],
    ["error:unsupported", "error"], ["error:timeout", "error"], [42, "error"], ["", "error"],
  ];
  for (const [raw, want] of cases) {
    const r = shotRequest(parseCaptureResult(raw));
    const body = typeof r.body === "string" ? new TextEncoder().encode(r.body) : r.body;
    const v = validateShotBody(r.contentType, body);
    assert.ok(v.ok, String(raw));
    assert.equal(v.ok && v.status, want);
    if (v.ok) shotView({ capable: true, shotAt: T("09:01:00").toISOString(), shotStatus: v.status, hours: H, holidays: none, now: T("09:02:00") });
  }
});
