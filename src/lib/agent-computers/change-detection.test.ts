import { test } from "node:test";
import assert from "node:assert/strict";
import { detectChanges, isStalePatch, type PrevSnapshot } from "./change-detection";

const BASE: PrevSnapshot = {
  osRelease: "22H2",
  osGenuine: true,
  osLicenseChannel: "Volume:GVLK",
  officeGenuine: true,
  officeChannel: "Volume:GVLK",
  lastPatchKb: "KB5072653",
  edrInstalled: true,
  diskSerials: ["DISK-A", "DISK-B"],
  ramSerials: ["RAM-1", "RAM-2"],
  softwareNames: ["Google Chrome", "7-Zip"],
  secureBootEnabled: true,
  bitlockerStatus: "FullyEncrypted",
  localAdminNames: ["Administrator", "itsupport"],
};

test("เครื่องใหม่ (ไม่มี prev) ไม่ถือว่ามีอะไรเปลี่ยน", () => {
  assert.deepEqual(detectChanges(null, BASE), []);
});

test("ไม่มีอะไรต่างเลย ไม่ log อะไร", () => {
  assert.deepEqual(detectChanges(BASE, { ...BASE }), []);
});

test("ลงแพตช์ใหม่ -> os_patch (info)", () => {
  const changes = detectChanges(BASE, { ...BASE, lastPatchKb: "KB9999999" });
  assert.equal(changes.length, 1);
  assert.equal(changes[0].kind, "os_patch");
  assert.equal(changes[0].severity, "info");
});

test("Windows genuine true -> false = critical", () => {
  const changes = detectChanges(BASE, { ...BASE, osGenuine: false });
  const c = changes.find((c) => c.kind === "license_windows");
  assert.ok(c);
  assert.equal(c!.severity, "critical");
});

test("Windows genuine false -> true = info (ไม่ใช่ critical)", () => {
  const prev = { ...BASE, osGenuine: false };
  const changes = detectChanges(prev, { ...prev, osGenuine: true });
  const c = changes.find((c) => c.kind === "license_windows");
  assert.ok(c);
  assert.equal(c!.severity, "info");
});

test("EDR ถูกถอน -> critical", () => {
  const changes = detectChanges(BASE, { ...BASE, edrInstalled: false });
  const c = changes.find((c) => c.kind === "edr");
  assert.ok(c);
  assert.equal(c!.severity, "critical");
  assert.match(c!.detail, /ถูกถอนออก/);
});

test("EDR ถูกติดตั้งเพิ่ม -> info", () => {
  const prev = { ...BASE, edrInstalled: false };
  const changes = detectChanges(prev, { ...prev, edrInstalled: true });
  const c = changes.find((c) => c.kind === "edr");
  assert.equal(c!.severity, "info");
});

test("ลงซอฟต์แวร์ใหม่ -> software_installed", () => {
  const changes = detectChanges(BASE, { ...BASE, softwareNames: [...BASE.softwareNames, "KMSpico"] });
  const c = changes.find((c) => c.kind === "software_installed");
  assert.ok(c);
  assert.match(c!.detail, /KMSpico/);
});

test("ถอนซอฟต์แวร์ -> software_removed", () => {
  const changes = detectChanges(BASE, { ...BASE, softwareNames: ["Google Chrome"] });
  const c = changes.find((c) => c.kind === "software_removed");
  assert.ok(c);
  assert.match(c!.detail, /7-Zip/);
});

// Regression: ห้ามติดตาม version เปลี่ยน (Chrome 120 -> 121 ไม่ควร log อะไร) — ตกลงกันไว้ตอน grill
test("เปลี่ยนแค่ version ของซอฟต์แวร์ (ชื่อเดิม) ไม่ถือว่าเปลี่ยน", () => {
  // เทียบด้วยชื่อล้วน ไม่มี version ในโครงสร้าง softwareNames อยู่แล้ว — จำลองว่าชื่อไม่เปลี่ยนเลย
  const changes = detectChanges(BASE, { ...BASE, softwareNames: [...BASE.softwareNames] });
  assert.equal(changes.filter((c) => c.kind === "software_installed" || c.kind === "software_removed").length, 0);
});

test("ดิสก์ถูกถอด -> hardware_disk (warning)", () => {
  const changes = detectChanges(BASE, { ...BASE, diskSerials: ["DISK-A"] });
  const c = changes.find((c) => c.kind === "hardware_disk");
  assert.ok(c);
  assert.equal(c!.severity, "warning");
  assert.match(c!.detail, /DISK-B/);
});

test("ดิสก์เพิ่มใหม่ -> hardware_disk (info)", () => {
  const changes = detectChanges(BASE, { ...BASE, diskSerials: [...BASE.diskSerials, "DISK-C"] });
  const c = changes.find((c) => c.kind === "hardware_disk");
  assert.ok(c);
  assert.equal(c!.severity, "info");
});

test("RAM ถูกถอด -> hardware_ram (warning)", () => {
  const changes = detectChanges(BASE, { ...BASE, ramSerials: ["RAM-1"] });
  const c = changes.find((c) => c.kind === "hardware_ram");
  assert.ok(c);
  assert.equal(c!.severity, "warning");
});

test("Feature update (22H2 -> 23H2) -> os_release", () => {
  const changes = detectChanges(BASE, { ...BASE, osRelease: "23H2" });
  const c = changes.find((c) => c.kind === "os_release");
  assert.ok(c);
  assert.equal(c!.severity, "info");
});

test("เพิ่มสมาชิก local admin ใหม่ -> security_local_admin (critical)", () => {
  const changes = detectChanges(BASE, { ...BASE, localAdminNames: [...BASE.localAdminNames, "hacker"] });
  const c = changes.find((c) => c.kind === "security_local_admin");
  assert.ok(c);
  assert.equal(c!.severity, "critical");
  assert.match(c!.detail, /hacker/);
});

test("ถอนสมาชิก local admin -> security_local_admin (warning)", () => {
  const changes = detectChanges(BASE, { ...BASE, localAdminNames: ["Administrator"] });
  const c = changes.find((c) => c.kind === "security_local_admin");
  assert.ok(c);
  assert.equal(c!.severity, "warning");
});

test("Secure Boot ถูกปิด -> security_secure_boot (critical)", () => {
  const changes = detectChanges(BASE, { ...BASE, secureBootEnabled: false });
  const c = changes.find((c) => c.kind === "security_secure_boot");
  assert.ok(c);
  assert.equal(c!.severity, "critical");
});

test("Secure Boot ถูกเปิด -> security_secure_boot (info ไม่ใช่ critical)", () => {
  const changes = detectChanges({ ...BASE, secureBootEnabled: false }, { ...BASE, secureBootEnabled: true });
  const c = changes.find((c) => c.kind === "security_secure_boot");
  assert.ok(c);
  assert.equal(c!.severity, "info");
});

test("BitLocker ถูกปิด (decrypted) -> security_bitlocker (critical)", () => {
  const changes = detectChanges(BASE, { ...BASE, bitlockerStatus: "FullyDecrypted" });
  const c = changes.find((c) => c.kind === "security_bitlocker");
  assert.ok(c);
  assert.equal(c!.severity, "critical");
});

test("isStalePatch: null = ไม่ค้าง (ไม่มีข้อมูลพอจะฟันธง)", () => {
  assert.equal(isStalePatch(null), false);
});

test("isStalePatch: แพตช์เมื่อ 30 วันก่อน = ไม่ค้าง", () => {
  const d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  assert.equal(isStalePatch(d), false);
});

test("isStalePatch: แพตช์เมื่อ 61 วันก่อน = ค้าง (เกิน 60 วันตามที่ตกลงกัน)", () => {
  const d = new Date(Date.now() - 61 * 24 * 60 * 60 * 1000);
  assert.equal(isStalePatch(d), true);
});
