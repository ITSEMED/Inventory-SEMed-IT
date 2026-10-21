import { test } from "node:test";
import assert from "node:assert/strict";
import { IDLE_TIMEOUT_MS } from "./session-config";
import { IDLE_SERVER_GRACE_MS, decideIdle, loginTimeMs, makeIdleCookie, readIdleCookie } from "./idle-cookie";

process.env.ENCRYPTION_KEY ??= "test-key-idle-cookie";
const NOW = 1_800_000_000_000;
const LIMIT = IDLE_TIMEOUT_MS + IDLE_SERVER_GRACE_MS;

test("คุกกี้ idle: อ่านคืนเวลาได้เฉพาะ session เดียวกันและลายเซ็นไม่ถูกแก้", async () => {
  const v = await makeIdleCookie("sess-a", NOW - 1000);
  assert.ok(v);
  assert.equal(await readIdleCookie(v!, "sess-a", NOW), NOW - 1000);
  assert.equal(await readIdleCookie(v!, "sess-b", NOW), null, "คุกกี้ของ session อื่น");
  const [ts, sig] = v!.split(".");
  assert.equal(await readIdleCookie(`${Number(ts) + 60_000}.${sig}`, "sess-a", NOW), null, "แก้เวลาเอง");
  assert.equal(await readIdleCookie(String(NOW), "sess-a", NOW), null, "รูปแบบเดิม (ตัวเลขล้วน) ที่ client เขียนเอง");
  assert.equal(await readIdleCookie(undefined, "sess-a", NOW), null);
  const future = await makeIdleCookie("sess-a", NOW + 10 * 60_000);
  assert.equal(await readIdleCookie(future!, "sess-a", NOW), null, "เวลาในอนาคต");
});

test("decideIdle: คุกกี้ใช้ได้ → นับจากคุกกี้, เกินเวลา+ผ่อนผัน → หมดเวลา", () => {
  assert.deepEqual(decideIdle({ cookieTs: NOW - 5_000, loginAt: NOW - 10 * LIMIT, now: NOW, throttleMs: 20_000 }), { kind: "ok", refresh: false });
  assert.deepEqual(decideIdle({ cookieTs: NOW - 30_000, loginAt: null, now: NOW, throttleMs: 20_000 }), { kind: "ok", refresh: true });
  assert.deepEqual(decideIdle({ cookieTs: NOW - LIMIT - 1, loginAt: NOW, now: NOW, throttleMs: 20_000 }), { kind: "expired" }, "คุกกี้ชนะเวลาล็อกอิน");
  assert.deepEqual(decideIdle({ cookieTs: NOW - IDLE_TIMEOUT_MS - 60_000, loginAt: null, now: NOW, throttleMs: 20_000 }), { kind: "ok", refresh: true }, "อยู่ในช่วงผ่อนผัน");
});

test("decideIdle: ไม่มีคุกกี้ (ลบทิ้ง) → นับจากเวลาล็อกอิน ไม่ใช่ 'เพิ่งเข้าใหม่'", () => {
  assert.deepEqual(decideIdle({ cookieTs: null, loginAt: NOW - LIMIT - 1, now: NOW, throttleMs: 20_000 }), { kind: "expired" });
  assert.deepEqual(decideIdle({ cookieTs: null, loginAt: NOW - 60_000, now: NOW, throttleMs: 20_000 }), { kind: "ok", refresh: true });
  assert.deepEqual(decideIdle({ cookieTs: null, loginAt: null, now: NOW, throttleMs: 20_000 }), { kind: "ok", refresh: true });
});

test("loginTimeMs: ใช้ amr ล่าสุด ถอยไป iat ถ้าไม่มี", () => {
  assert.equal(loginTimeMs({ amr: [{ method: "password", timestamp: 100 }, { method: "otp", timestamp: 200 }], iat: 999 }), 200_000);
  assert.equal(loginTimeMs({ iat: 999 }), 999_000);
  assert.equal(loginTimeMs({ amr: [], iat: 5 }), 5_000);
  assert.equal(loginTimeMs({}), null);
});
