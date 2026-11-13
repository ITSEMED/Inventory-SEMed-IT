import test from "node:test";
import assert from "node:assert/strict";
import { addMonthsISO, DEFAULT_POLICY, normalizeEscalationDays, parsePolicy, policyToStored } from "./policy.pure";

test("parsePolicy: ไม่มีค่า/JSON พัง = ค่าเริ่มต้นทั้งหมด (ระบบทำงานเหมือนก่อนมีหน้าตั้งค่า)", () => {
  assert.deepEqual(parsePolicy(null), DEFAULT_POLICY);
  assert.deepEqual(parsePolicy("{oops"), DEFAULT_POLICY);
  assert.deepEqual(parsePolicy("[1,2]"), DEFAULT_POLICY);
});

test("parsePolicy: ช่องที่ตั้งไว้ทับเฉพาะช่องนั้น · นอกช่วงถูกปัด · ผิดชนิดใช้ค่าเริ่มต้น", () => {
  const p = parsePolicy(JSON.stringify({ alertWindows: { sim: 45, warranty: 9999, contract: "abc" }, redTierDays: 0, upsBatteryMonths: 18 }));
  assert.equal(p.alertWindows.sim, 45);
  assert.equal(p.alertWindows.warranty, 365);
  assert.equal(p.alertWindows.contract, DEFAULT_POLICY.alertWindows.contract);
  assert.equal(p.alertWindows.ups, DEFAULT_POLICY.alertWindows.ups);
  assert.equal(p.redTierDays, 1);
  assert.equal(p.upsBatteryMonths, 18);
});

test("parsePolicy: ชื่อองค์กรว่าง = ค่าเริ่มต้น · ตัดความยาวตามเพดาน", () => {
  const p = parsePolicy(JSON.stringify({ org: { name: "   ", shortName: "X".repeat(50) } }));
  assert.equal(p.org.name, DEFAULT_POLICY.org.name);
  assert.equal(p.org.shortName.length, 20);
});

test("normalizeEscalationDays: ไม่ซ้ำ เรียงมาก→น้อย ปัดเข้าช่วง · ว่าง = null", () => {
  assert.deepEqual(normalizeEscalationDays([7, 30, 7, -3, 500]), [365, 30, 7, 0]);
  assert.equal(normalizeEscalationDays([]), null);
  assert.equal(normalizeEscalationDays("x"), null);
});

test("policyToStored: เก็บเฉพาะช่องที่ต่างจากค่าเริ่มต้น · อ่านกลับได้ค่าเดิม", () => {
  assert.deepEqual(policyToStored(DEFAULT_POLICY), {});
  const p = parsePolicy(JSON.stringify({ alertWindows: { sim: 60 }, escalationDays: [30, 7, 0] }));
  assert.deepEqual(policyToStored(p), { alertWindows: { sim: 60 }, escalationDays: [30, 7, 0] });
  assert.deepEqual(parsePolicy(JSON.stringify(policyToStored(p))), p);
});

test("addMonthsISO: 24 เดือน = +2 ปีแบบเดิม · วันที่ไม่มีในเดือนปลายทางปัดเป็นวันสุดท้าย", () => {
  assert.equal(addMonthsISO("2026-07-25", 24), "2028-07-25");
  assert.equal(addMonthsISO("2024-02-29", 24), "2026-02-28");
  assert.equal(addMonthsISO("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsISO("2026-11-15", 18), "2028-05-15");
  assert.equal(addMonthsISO("bad", 3), "");
});
