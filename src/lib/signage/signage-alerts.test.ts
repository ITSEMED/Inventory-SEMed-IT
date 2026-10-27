import test from "node:test";
import assert from "node:assert/strict";
import { buildSignageAlerts, type SignageAlertScreen } from "./signage-alerts";

// 2569-10-27 (จันทร์) 10:00 เวลาไทย = 03:00 UTC · เวลาเปิดเริ่มต้น 07:30–16:00
const NOW = Date.UTC(2026, 9, 27, 3, 0);
const hoursBySite = new Map([[1, { open: "07:30", close: "16:00", days: [1, 2, 3, 4, 5, 6] }]]);
const base: SignageAlertScreen = { id: 7, name: "จอล็อบบี้", siteId: 1, siteName: "โรงพยาบาล", lastSeenAt: new Date(NOW - 90 * 60_000), needsBox: false, hoursOverride: null };

test("จอ down ในเวลาเปิด → 1 รายการ ชื่อจอ + สาขา + ขาดสัญญาณ", () => {
  const r = buildSignageAlerts([base], NOW, hoursBySite, new Set()).screenOffline;
  assert.equal(r.length, 1);
  assert.equal(r[0].name, "จอล็อบบี้");
  assert.match(r[0].sub, /โรงพยาบาล/);
  assert.match(r[0].sub, /ขาดสัญญาณ 90 นาที/);
  assert.equal(r[0].entityId, 7);
});

test("จอนอกเวลา (off) → ไม่มีรายการ", () => {
  const night = Date.UTC(2026, 9, 27, 15, 0); // 22:00 ไทย
  assert.equal(buildSignageAlerts([base], night, hoursBySite, new Set()).screenOffline.length, 0);
});

test("วันหยุดองค์กร → ไม่มีรายการ", () => {
  assert.equal(buildSignageAlerts([base], NOW, hoursBySite, new Set(["2026-10-27"])).screenOffline.length, 0);
});

test("จอ needsBox ที่หลุด → box ข้อความควรใช้กล่อง Android", () => {
  const r = buildSignageAlerts([{ ...base, needsBox: true }], NOW, hoursBySite, new Set()).screenOffline;
  assert.equal(r.length, 1);
  assert.match(r[0].sub, /ควรใช้กล่อง Android/);
  assert.ok(r[0].conditionParts.startsWith("box:"));
});

test("จอที่เห็นสัญญาณล่าสุดเมื่อกี้ → ไม่มีรายการ · จอไม่เคยเชื่อมต่อ → มี", () => {
  assert.equal(buildSignageAlerts([{ ...base, lastSeenAt: new Date(NOW - 60_000) }], NOW, hoursBySite, new Set()).screenOffline.length, 0);
  const never = buildSignageAlerts([{ ...base, lastSeenAt: null }], NOW, hoursBySite, new Set()).screenOffline;
  assert.equal(never.length, 1);
  assert.match(never[0].sub, /ยังไม่เคยเชื่อมต่อ/);
});

test("hoursOverride ของจอทับเวลาสาขา", () => {
  const late = { open: "13:00", close: "17:00", days: [1] };
  assert.equal(buildSignageAlerts([{ ...base, hoursOverride: late }], NOW, hoursBySite, new Set()).screenOffline.length, 0);
});
