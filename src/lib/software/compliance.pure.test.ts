import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildFindings, checkLicense, licenseResult, matchesComplianceFilter, summarizeCompliance, type ComplianceLicense,
} from "./compliance.pure";

const plan = (used: number, total: number | null, name = "ที่นั่ง", id = 1) => ({ id, name, used, total, perSeatYear: null });
const lic = (over: Partial<ComplianceLicense> = {}): ComplianceLicense => ({
  id: 1, cancelled: false, startISO: "2026-04-03", endISO: "2027-04-02", daysToExpiry: 177, expiringWindowDays: 90, plans: [plan(117, 123)], yearly: null,
  name: "Microsoft 365", endLabel: "2 เม.ย. 2570", hasContract: true, keyCount: 1, isoNo: "SW-EXT-APP-001", ...over,
});

test("ข้อตรวจที่นั่ง: เกินสิทธิ์ = ไม่ผ่าน (นับรายแผน) · ไม่ระบุจำนวนสิทธิ์ = ข้อสังเกต · ใช้เท่าสิทธิ์พอดี = ผ่าน", () => {
  assert.equal(checkLicense(lic(), "seats"), "pass");
  assert.equal(checkLicense(lic({ plans: [plan(2, 2)] }), "seats"), "pass");
  assert.equal(checkLicense(lic({ plans: [plan(100, 123, "Basic", 1), plan(18, 17, "Standard", 2)] }), "seats"), "fail");
  assert.equal(checkLicense(lic({ plans: [plan(6, null)] }), "seats"), "note");
  // เกินสิทธิ์ร้ายแรงกว่าไม่ระบุจำนวน
  assert.equal(checkLicense(lic({ plans: [plan(6, null, "A", 1), plan(4, 3, "B", 2)] }), "seats"), "fail");
});

test("ข้อตรวจอายุสิทธิ์: หมดอายุ = ไม่ผ่าน · เหลือไม่เกิน 90 วัน = ข้อสังเกต · ไม่มีวันหมดอายุ = ผ่าน", () => {
  assert.equal(checkLicense(lic({ daysToExpiry: -1 }), "term"), "fail");
  assert.equal(checkLicense(lic({ daysToExpiry: 0 }), "term"), "note");
  assert.equal(checkLicense(lic({ daysToExpiry: 90 }), "term"), "note");
  assert.equal(checkLicense(lic({ daysToExpiry: 91 }), "term"), "pass");
  assert.equal(checkLicense(lic({ daysToExpiry: null, endISO: null }), "term"), "pass");
});

test("ข้อตรวจหลักฐาน: ต้องมีสัญญาหรือคีย์ และผูกทะเบียน ISO — ขาดได้แค่ข้อสังเกต ไม่มีทางไม่ผ่าน", () => {
  assert.equal(checkLicense(lic(), "evidence"), "pass");
  assert.equal(checkLicense(lic({ hasContract: false }), "evidence"), "pass");
  assert.equal(checkLicense(lic({ keyCount: 0 }), "evidence"), "pass");
  assert.equal(checkLicense(lic({ isoNo: null }), "evidence"), "note");
  assert.equal(checkLicense(lic({ hasContract: false, keyCount: 0 }), "evidence"), "note");
});

test("ผลรวมของใบ = ข้อที่ร้ายแรงสุด", () => {
  assert.equal(licenseResult(lic()), "pass");
  assert.equal(licenseResult(lic({ isoNo: null })), "note");
  assert.equal(licenseResult(lic({ isoNo: null, daysToExpiry: -12 })), "fail");
});

test("สิ่งที่ตรวจพบ: ข้อที่ไม่เป็นไปตามสิทธิ์ขึ้นก่อน หนึ่งใบมีได้หลายข้อ และบอกชื่อแผนเมื่อใบมีหลายแผน", () => {
  const all = [
    lic({ id: 1, isoNo: null }),
    lic({ id: 2, name: "AutoCAD LT", plans: [plan(4, 3)], daysToExpiry: 69, endLabel: "15 ธ.ค. 2569" }),
    lic({ id: 3, name: "M365", plans: [plan(100, 123, "Basic", 1), plan(18, 17, "Standard", 2)] }),
    lic({ id: 4, name: "Zoom", hasContract: false, keyCount: 0, isoNo: null }),
  ];
  const f = buildFindings(all);
  assert.deepEqual(f.map((x) => [x.severity, x.licenseId]), [["fail", 2], ["fail", 3], ["note", 1], ["note", 2], ["note", 4], ["note", 4]]);
  assert.equal(f[0].what, "ใช้ 4 จากสิทธิ์ 3 เกิน 1 ที่นั่ง");
  assert.equal(f[1].what, "ใช้ 18 จากสิทธิ์ 17 เกิน 1 ที่นั่ง (แผน Standard)");
  assert.equal(f[3].what, "สิทธิ์จะหมดอายุ 15 ธ.ค. 2569 อีก 69 วัน");
});

test("สิ่งที่ตรวจพบ: ใบที่ผ่านทุกข้อไม่มีรายการ · หมดอายุบอกจำนวนวันที่ผ่านมา", () => {
  assert.deepEqual(buildFindings([lic()]), []);
  const [f] = buildFindings([lic({ daysToExpiry: -12, endLabel: "25 ก.ย. 2569" })]);
  assert.equal(f.severity, "fail");
  assert.equal(f.what, "สิทธิ์หมดอายุเมื่อ 25 ก.ย. 2569 ผ่านมา 12 วัน");
});

test("ตัวกรอง: ตามผลรวม หรือใบที่ยังไม่ผ่านข้อตรวจหนึ่ง (รวมข้อสังเกต)", () => {
  const over = lic({ plans: [plan(4, 3)] });
  const noIso = lic({ isoNo: null });
  assert.equal(matchesComplianceFilter(over, "fail"), true);
  assert.equal(matchesComplianceFilter(over, "seats"), true);
  assert.equal(matchesComplianceFilter(over, "evidence"), false);
  assert.equal(matchesComplianceFilter(noIso, "note"), true);
  assert.equal(matchesComplianceFilter(noIso, "evidence"), true);
  assert.equal(matchesComplianceFilter(noIso, "pass"), false);
  assert.equal(matchesComplianceFilter(lic(), "all"), true);
});

test("สรุป: นับใบตามผลรวม นับข้อที่พบแยกจากจำนวนใบ และ % คิดจากใบที่ไม่มีข้อไม่ผ่าน (ไม่มีใบ = null)", () => {
  const all = [lic({ id: 1 }), lic({ id: 2, isoNo: null }), lic({ id: 3, plans: [plan(4, 3)], daysToExpiry: -3, isoNo: null }), lic({ id: 4, plans: [plan(1, 2, "A", 1), plan(1, 2, "B", 2)] })];
  const s = summarizeCompliance(all);
  assert.deepEqual(s.byResult, { pass: 2, note: 1, fail: 1 });
  assert.equal(s.licenses, 4);
  assert.equal(s.plans, 5);
  assert.equal(s.failFindings, 2);
  assert.equal(s.noteFindings, 2);
  assert.equal(s.compliantPct, 75);
  assert.equal(summarizeCompliance([]).compliantPct, null);
});
