import { test } from "node:test";
import assert from "node:assert/strict";
import { embedVerdict, isBlockedAddress } from "./web-embed.pure";

test("embedVerdict: ไม่มี header = ฝังได้", () => {
  assert.deepEqual(embedVerdict({ xfo: null, csp: null }), { blocked: false, reason: null });
  assert.equal(embedVerdict({ xfo: "", csp: "" }).blocked, false);
});

test("embedVerdict: X-Frame-Options บล็อก", () => {
  assert.equal(embedVerdict({ xfo: "DENY", csp: null }).blocked, true);
  assert.equal(embedVerdict({ xfo: "SameOrigin", csp: null }).blocked, true);
  assert.equal(embedVerdict({ xfo: "ALLOW-FROM https://a.com", csp: null }).blocked, true);
});

test("embedVerdict: CSP frame-ancestors", () => {
  assert.equal(embedVerdict({ xfo: null, csp: "frame-ancestors 'none'" }).blocked, true);
  assert.equal(embedVerdict({ xfo: null, csp: "default-src 'self'; frame-ancestors 'self'" }).blocked, true);
  assert.equal(embedVerdict({ xfo: null, csp: "frame-ancestors *" }).blocked, false);
  assert.equal(embedVerdict({ xfo: null, csp: "frame-ancestors https://x.com https://y.com" }).blocked, true);
  // ไม่มี frame-ancestors ใน CSP = ไม่บล็อกด้วยเหตุนี้
  assert.equal(embedVerdict({ xfo: null, csp: "default-src 'self'; script-src 'self'" }).blocked, false);
});

test("embedVerdict: XFO มาก่อน CSP (เจอ DENY ก็พอ)", () => {
  assert.equal(embedVerdict({ xfo: "DENY", csp: "frame-ancestors *" }).blocked, true);
});

test("isBlockedAddress: IPv4 ภายใน/สงวน = บล็อก", () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.1", "172.16.0.1", "172.31.255.255",
    "169.254.169.254", "0.0.0.0", "100.64.0.1", "224.0.0.1", "255.255.255.255"]) {
    assert.equal(isBlockedAddress(ip), true, `${ip} ควรบล็อก`);
  }
});

test("isBlockedAddress: IPv4 สาธารณะ = ผ่าน", () => {
  for (const ip of ["8.8.8.8", "1.1.1.1", "142.250.80.46", "172.15.0.1", "172.32.0.1", "11.0.0.1"]) {
    assert.equal(isBlockedAddress(ip), false, `${ip} ควรผ่าน`);
  }
});

test("isBlockedAddress: IPv6 ภายใน = บล็อก, สาธารณะ = ผ่าน", () => {
  assert.equal(isBlockedAddress("::1"), true);
  assert.equal(isBlockedAddress("fe80::1"), true);
  assert.equal(isBlockedAddress("fc00::1"), true);
  assert.equal(isBlockedAddress("fd12:3456::1"), true);
  assert.equal(isBlockedAddress("ff02::1"), true);
  assert.equal(isBlockedAddress("::ffff:127.0.0.1"), true);  // IPv4-mapped loopback
  assert.equal(isBlockedAddress("[::1]"), true);              // มีวงเล็บ
  assert.equal(isBlockedAddress("2001:4860:4860::8888"), false); // Google DNS v6
});

test("isBlockedAddress: แปลงไม่ได้ = บล็อกไว้ก่อน", () => {
  assert.equal(isBlockedAddress("not-an-ip"), true);
  assert.equal(isBlockedAddress("999.1.1.1"), true);
});
