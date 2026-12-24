import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveTabletStatus, naturalCompare, nextTabletName, rollupCheckout, sortTablets, tabletDisplayName, tabletNameKey, effectiveTabletName } from "./status.pure";
import { declaredTotal, matchTabletNames, parseThaiDate, sanitizeReading } from "./vision.pure";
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

test("Tablet Name: เรียงตามชื่อ 01..30 · ไม่มีชื่อใช้รหัสทรัพย์สิน", () => {
  const rows = [{ number: "07001003", name: "10", status: "AVAILABLE" as const }, { number: "07001001", name: "02", status: "AVAILABLE" as const }, { number: "07001002", name: null, status: "AVAILABLE" as const }];
  assert.deepEqual(sortTablets(rows, "number_asc").map((r) => r.name), ["02", "10", null]);
  assert.equal(tabletDisplayName(" 05 ", "07001001"), "05");
  assert.equal(tabletDisplayName(null, "07001001"), "07001001");
});

test("Tablet Name: ไม่มีชื่อใช้ NO ของข้อมูลเฉพาะแท็บเล็ต", () => {
  assert.equal(effectiveTabletName("05", "11"), "05");
  assert.equal(effectiveTabletName(null, " 11 "), "11");
  assert.equal(effectiveTabletName("  ", "11"), "11");
  assert.equal(effectiveTabletName(null, null), null);
});

test("ชื่อถัดไปที่ว่าง และเทียบชื่อซ้ำ", () => {
  assert.equal(nextTabletName([]), "01");
  assert.equal(nextTabletName(["01", "02", "04", "Tablet X"]), "03");
  assert.equal(nextTabletName(["1", "2"]), "03");
  assert.equal(nextTabletName(["29", "30"]), "01");
  assert.equal(tabletNameKey("01"), tabletNameKey("1"));
  assert.equal(tabletNameKey("A-1"), tabletNameKey("a-1"));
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

test("อ่านวันที่ไทยจากกระดาษ", () => {
  assert.equal(parseThaiDate("12/12/69"), "2026-12-12");
  assert.equal(parseThaiDate("1/2/2569"), "2026-02-01");
  assert.equal(parseThaiDate("12-12-2026"), "2026-12-12");
  assert.equal(parseThaiDate("31/02/69"), null);
  assert.equal(parseThaiDate("สิบสอง"), null);
  assert.equal(parseThaiDate(null), null);
});

test("sanitizeReading: ตัดค่าแปลกจาก AI", () => {
  const r = sanitizeReading({ company: " บ.สวารอฟสกี้ ", dateText: "12/12/69", papers: [{ text: "1/4 6 เครื่อง", declaredCount: 6 }, { text: "", declaredCount: 1 }, { text: "x", declaredCount: -3 }], tabletNumbers: ["30", 16, "", null], unreadable: 2.5, notes: 5 });
  assert.equal(r.company, "บ.สวารอฟสกี้");
  assert.equal(r.date, "2026-12-12");
  assert.deepEqual(r.papers, [{ text: "1/4 6 เครื่อง", declaredCount: 6 }, { text: "x", declaredCount: null }]);
  assert.deepEqual(r.tabletNumbers, ["30", "16"]);
  assert.equal(r.unreadable, 0);
  assert.equal(r.notes, null);
  assert.deepEqual(sanitizeReading("junk").tabletNumbers, []);
});

test("จับคู่เลขในรูปด้วย NO เป็นหลัก แม้ชื่อเครื่องเป็นอย่างอื่น", () => {
  const cards = [
    { id: 1, number: "07001001", name: "Tablet ABC123", noLabel: "11", status: "AVAILABLE" as const },
    { id: 2, number: "07001002", name: "11", noLabel: "12", status: "AVAILABLE" as const },
  ];
  const m = matchTabletNames(["11", "12"], cards);
  assert.deepEqual(m.matched.map((c) => c.id), [1, 2]);
});

test("จับคู่เลขในรูปกับ Tablet Name", () => {
  const cards = [
    { id: 1, number: "07001001", name: "02", status: "AVAILABLE" as const },
    { id: 2, number: "07001002", name: "11", status: "PENDING" as const },
    { id: 3, number: "07001003", name: "30", status: "AVAILABLE" as const },
    { id: 4, number: "07001004", name: null, status: "AVAILABLE" as const },
  ];
  const m = matchTabletNames(["2", "11", "30", "99", "02", "7001004"], cards);
  assert.deepEqual(m.matched.map((c) => c.id), [1, 3]);
  assert.deepEqual(m.unavailable.map((c) => c.id), [2]);
  assert.deepEqual(m.notFound, ["99", "7001004"]);
  assert.deepEqual(m.duplicates, ["02"]);
  assert.equal(declaredTotal([{ text: "a", declaredCount: 6 }, { text: "b", declaredCount: 4 }]), 10);
  assert.equal(declaredTotal([{ text: "a", declaredCount: null }]), null);
});
