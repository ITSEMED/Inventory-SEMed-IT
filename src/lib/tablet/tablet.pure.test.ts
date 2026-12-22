import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveTabletStatus, naturalCompare, rollupCheckout, sortTablets } from "./status.pure";
import { buildCommandParams, isTabletCommand, isValidApkUrl, isValidPackageName, TABLET_COMMANDS } from "./commands";

test("สถานะเครื่อง: ยืมอยู่ชนะทุกอย่าง · repair = รอตรวจสอบ · ที่เหลือว่าง", () => {
  assert.equal(deriveTabletStatus({ assetStatus: "spare", hasActiveLoan: true }), "PENDING");
  assert.equal(deriveTabletStatus({ assetStatus: "repair", hasActiveLoan: true }), "PENDING");
  assert.equal(deriveTabletStatus({ assetStatus: "repair", hasActiveLoan: false }), "WAIT");
  assert.equal(deriveTabletStatus({ assetStatus: "active", hasActiveLoan: false }), "AVAILABLE");
  assert.equal(deriveTabletStatus({ assetStatus: "spare", hasActiveLoan: false }), "AVAILABLE");
});

test("เรียงเลขเครื่องแบบ natural: 2 ก่อน 10", () => {
  assert.ok(naturalCompare("T2", "T10") < 0);
  assert.deepEqual(
    sortTablets([{ number: "10", status: "AVAILABLE" as const }, { number: "2", status: "AVAILABLE" as const }, { number: "1", status: "AVAILABLE" as const }], "number_asc").map((r) => r.number),
    ["1", "2", "10"],
  );
});

test("เรียงตามสถานะ: ใช้งานอยู่ → รอตรวจสอบ → ว่าง", () => {
  const rows = [
    { number: "1", status: "AVAILABLE" as const },
    { number: "2", status: "WAIT" as const },
    { number: "3", status: "PENDING" as const },
  ];
  assert.deepEqual(sortTablets(rows, "status").map((r) => r.status), ["PENDING", "WAIT", "AVAILABLE"]);
});

test("สถานะรวมของรายการเบิก", () => {
  assert.equal(rollupCheckout([{ status: "picked_up", returnedCondition: null }, { status: "returned", returnedCondition: "good" }]), "PENDING");
  assert.equal(rollupCheckout([{ status: "returned", returnedCondition: "good" }, { status: "returned", returnedCondition: "good" }]), "DONE");
  assert.equal(rollupCheckout([{ status: "returned", returnedCondition: "good" }, { status: "returned", returnedCondition: "damaged" }]), "ALERT");
  assert.equal(rollupCheckout([{ status: "cancelled", returnedCondition: null }]), "CANCELLED");
});

test("คำสั่งอันตรายต้องเป็นของแอดมินเท่านั้น", () => {
  for (const k of ["wipe", "shutdown", "allow_factory_reset", "install_app"] as const) {
    assert.equal((TABLET_COMMANDS[k] as { adminOnly?: boolean }).adminOnly, true, k);
  }
  assert.equal((TABLET_COMMANDS.lock as { adminOnly?: boolean }).adminOnly, undefined);
});

test("whitelist คำสั่ง: ชื่อแปลกปลอม/prototype ถูกปฏิเสธ", () => {
  assert.equal(isTabletCommand("lock"), true);
  assert.equal(isTabletCommand("rm_rf"), false);
  assert.equal(isTabletCommand("constructor"), false);
  assert.equal(isTabletCommand("__proto__"), false);
});

test("package name และลิงก์ apk", () => {
  assert.equal(isValidPackageName("com.example.app"), true);
  assert.equal(isValidPackageName("example"), false);
  assert.equal(isValidPackageName("com.example; rm -rf"), false);
  assert.equal(isValidApkUrl("https://files.example.com/app.apk"), true);
  assert.equal(isValidApkUrl("http://files.example.com/app.apk"), false);
  assert.equal(isValidApkUrl("https://files.example.com/app.zip"), false);
  assert.equal(isValidApkUrl("javascript:alert(1)"), false);
});

test("buildCommandParams ตามชนิดคำสั่ง", () => {
  assert.deepEqual(buildCommandParams("lock", {}), { ok: true, params: {} });
  assert.deepEqual(buildCommandParams("hide_app", { packageName: " com.a.b " }), { ok: true, params: { packageName: "com.a.b" } });
  assert.equal(buildCommandParams("hide_app", { packageName: "x" }).ok, false);
  assert.equal(buildCommandParams("install_app", { url: "ftp://x/a.apk" }).ok, false);
});
