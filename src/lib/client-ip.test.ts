import test from "node:test";
import assert from "node:assert/strict";
import { getClientIp, limiterIp } from "./client-ip";

test("IPv4 คงเดิม", () => {
  assert.equal(limiterIp("203.0.113.7"), "203.0.113.7");
});

test("IPv6 ที่อยู่ต่างกันใน /64 เดียวกัน → คีย์เดียวกัน", () => {
  const a = limiterIp("2001:db8:abcd:12:1:2:3:4");
  const b = limiterIp("2001:0db8:abcd:0012:ffff::1");
  assert.equal(a, "2001:db8:abcd:12::/64");
  assert.equal(b, a);
});

test("IPv6 แบบย่อ", () => {
  assert.equal(limiterIp("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(limiterIp("::1"), "0:0:0:0::/64");
});

test("getClientIp ใช้ x-real-ip ก่อน แล้วตัวขวาสุดของ x-forwarded-for", () => {
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  assert.equal(getClientIp(h({ "x-real-ip": "198.51.100.1" })), "198.51.100.1");
  assert.equal(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 198.51.100.2" })), "198.51.100.2");
  assert.equal(getClientIp(h({})), "unknown");
});
