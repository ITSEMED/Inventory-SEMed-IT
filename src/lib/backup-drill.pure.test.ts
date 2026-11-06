import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonthsISO, validateDrill, normalizeChecks, drillAlertState, type DrillInput } from "./backup-drill.pure";

const ok: DrillInput = { drilledOn: "2026-11-06", backupFile: "backup-2026-11-04T11-05-32-784Z.json", target: "test_db", durationMin: 40, checks: [], result: "pass", note: "" };

test("addMonthsISO: ข้ามปี และวันสิ้นเดือนไม่ล้น", () => {
  assert.equal(addMonthsISO("2026-11-06", 3), "2027-02-06");
  assert.equal(addMonthsISO("2026-11-30", 3), "2027-02-28");
  assert.equal(addMonthsISO("2027-11-30", 3), "2028-02-29");
});

test("validateDrill: ข้อมูลครบผ่าน", () => {
  assert.deepEqual(validateDrill(ok, "2026-11-06"), {});
});

test("validateDrill: วันที่เลยวันนี้ / วันที่ไม่จริง / เป้าหมายแปลก / นาทีเพี้ยน", () => {
  assert.ok(validateDrill({ ...ok, drilledOn: "2026-11-07" }, "2026-11-06").drilledOn);
  assert.ok(validateDrill({ ...ok, drilledOn: "2026-02-30" }, "2026-11-06").drilledOn);
  assert.ok(validateDrill({ ...ok, target: "cloud" }, "2026-11-06").target);
  assert.ok(validateDrill({ ...ok, durationMin: 0 }, "2026-11-06").durationMin);
  assert.ok(validateDrill({ ...ok, durationMin: 2.5 }, "2026-11-06").durationMin);
  assert.ok(validateDrill({ ...ok, backupFile: " " }, "2026-11-06").backupFile);
});

test("validateDrill: ผลไม่ผ่าน/ผ่านบางส่วนต้องมีหมายเหตุ", () => {
  assert.ok(validateDrill({ ...ok, result: "partial" }, "2026-11-06").note);
  assert.deepEqual(validateDrill({ ...ok, result: "fail", note: "ตาราง x ไม่ครบ" }, "2026-11-06"), {});
});

test("normalizeChecks: ตัดรหัสแปลก เรียงตามรายการกลาง", () => {
  assert.deepEqual(normalizeChecks(["login", "x", "row_counts", "login"]), ["row_counts", "login"]);
});

test("drillAlertState: ยังไม่เคยซ้อม · ใกล้ครบ · เลยกำหนด · ยังไกล", () => {
  assert.deepEqual(drillAlertState(null, 0, null), { kind: "never", days: null });
  assert.equal(drillAlertState(null, 2, null), null);
  assert.equal(drillAlertState("2027-02-06", 1, 30), null);
  assert.deepEqual(drillAlertState("2027-02-06", 1, 14), { kind: "due", days: 14 });
  assert.deepEqual(drillAlertState("2027-02-06", 1, -3), { kind: "due", days: -3 });
});
