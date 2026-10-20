import test from "node:test";
import assert from "node:assert/strict";
import { signUserEmail, verifyUserEmail } from "./identity-header";
import { safeRedirectTarget } from "./safe-redirect";

process.env.ENCRYPTION_KEY ??= "test-key-for-identity-header";

test("ลายเซ็นของ proxy ผ่าน — email เดิม sig เดิม", async () => {
  const sig = await signUserEmail("staff@semed.co.th");
  assert.ok(sig);
  assert.equal(await verifyUserEmail("staff@semed.co.th", sig), true);
});

test("header ปลอม: ไม่มี sig / sig ของคนอื่น / sig มั่ว = ไม่เชื่อ", async () => {
  const sigStaff = await signUserEmail("staff@semed.co.th");
  assert.equal(await verifyUserEmail("admin@semed.co.th", null), false);
  assert.equal(await verifyUserEmail("admin@semed.co.th", sigStaff), false);
  assert.equal(await verifyUserEmail("admin@semed.co.th", "deadbeef"), false);
});

const REQ = "https://inventory.example.com/auth/callback?code=x";

test("next ภายในเว็บ ผ่าน", () => {
  assert.equal(safeRedirectTarget("/reset-password", REQ).href, "https://inventory.example.com/reset-password");
});

test("open redirect ทุกรูปแบบ ตกไป /dashboard", () => {
  for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/%09/evil.com", "https://evil.com", "evil.com", null]) {
    const t = safeRedirectTarget(bad, REQ);
    assert.equal(t.origin, "https://inventory.example.com", String(bad));
  }
});
