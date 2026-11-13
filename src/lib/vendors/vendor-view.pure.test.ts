import { test } from "node:test";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";
import assert from "node:assert/strict";
import {
  contractDaysLabel, contractTone, matchesVendorQuery, timelineTicks, toVendorView, usageBreakdown, vendorInitials,
  type VendorRow,
} from "./vendor-view.pure";

const row = (over: Partial<VendorRow> = {}): VendorRow => ({
  id: 1, name: "Advice", logoUrl: null, contact: null, phone: null, contactCount: 0, rating: null,
  serviceType: null, status: "active", contracts: [], use: {}, ...over,
});
const contract = (daysLeft: number, value: number | null = 1000, assetCount = 0) =>
  ({ id: daysLeft, contractNo: `CT-${daysLeft}`, title: "t", value, daysLeft, assetCount });

test("toVendorView: ร้านที่มีสัญญายังไม่หมดอายุอยู่กลุ่มสัญญา แม้จะซื้อของด้วย", () => {
  const v = toVendorView(row({ contracts: [contract(200)], use: { assets: 5, contracts: 1 } }), new Set(), DEFAULT_POLICY.alertWindows.contract);
  assert.equal(v.group, "contract");
  assert.equal(v.usage, 6);
  assert.equal(v.live, 1);
  assert.equal(v.nextDays, 200);
});

test("toVendorView: สัญญาหมดอายุแล้วทั้งหมด ไม่นับเป็นร้านที่มีสัญญา", () => {
  const v = toVendorView(row({ contracts: [contract(-5)], use: { repairTickets: 2, contracts: 1 } }), new Set(), DEFAULT_POLICY.alertWindows.contract);
  assert.equal(v.live, 0);
  assert.equal(v.expired, 1);
  assert.equal(v.group, "fix");
  assert.equal(v.nextDays, null);
});

test("toVendorView: นับสัญญาใกล้หมดตามเขต 60 วัน และรวมมูลค่ากับจำนวนเครื่อง", () => {
  const v = toVendorView(row({ contracts: [contract(0, 100, 2), contract(60, null, 3), contract(61, 50, 0)] }), new Set([1]), DEFAULT_POLICY.alertWindows.contract);
  assert.equal(v.expiring, 2);
  assert.equal(v.value, 150);
  assert.equal(v.assetCount, 5);
  assert.equal(v.similar, true);
});

test("toVendorView: ร้านที่ไม่ผูกกับอะไรเลยอยู่กลุ่มยังไม่เคยใช้", () => {
  assert.equal(toVendorView(row(), new Set(), DEFAULT_POLICY.alertWindows.contract).group, "none");
  assert.equal(toVendorView(row({ use: { stockTransactions: 1 } }), new Set(), DEFAULT_POLICY.alertWindows.contract).group, "buy");
});

test("usageBreakdown: แยกสัญญาที่ลบแล้วออกเป็นอีกบรรทัด และผลรวมเท่าเดิม", () => {
  const list = usageBreakdown({ use: { assets: 51, contracts: 2, maintenanceVisits: 0 }, contracts: [contract(10)] });
  assert.deepEqual(list.map((x) => [x.label, x.count]), [["อุปกรณ์", 51], ["สัญญา", 1], ["สัญญาที่ลบแล้ว", 1]]);
  assert.equal(list.reduce((s, x) => s + x.count, 0), 53);
});

test("matchesVendorQuery: ค้นจากชื่อ รหัส และเบอร์ที่พิมพ์ไม่มีขีด", () => {
  const v = row({ id: 6, name: "Powermatic", phone: "02-952-4400", serviceType: "เครื่องสำรองไฟ" });
  assert.ok(matchesVendorQuery("power", v));
  assert.ok(matchesVendorQuery("v-6", v));
  assert.ok(matchesVendorQuery("029524", v));
  assert.ok(matchesVendorQuery("สำรองไฟ", v));
  assert.ok(!matchesVendorQuery("advice", v));
  assert.ok(matchesVendorQuery("081-234", row({ phone: "0812345678" })));
  assert.ok(!matchesVendorQuery("099-1", row({ phone: "0812345678" })));
});

test("vendorInitials: ตัดคำนำหน้านิติบุคคล", () => {
  assert.equal(vendorInitials("Banana IT"), "BI");
  assert.equal(vendorInitials("3BB FIBRE"), "3F");
  assert.equal(vendorInitials("บริษัท ซีเคียวร์ เซอร์ฟ จำกัด"), "ซ");
  assert.equal(vendorInitials("Network Technical System Co., Ltd."), "NT");
});

test("contractTone / contractDaysLabel", () => {
  assert.equal(contractTone(-1, DEFAULT_POLICY.alertWindows.contract), "crit");
  assert.equal(contractTone(60, DEFAULT_POLICY.alertWindows.contract), "warn");
  assert.equal(contractTone(61, DEFAULT_POLICY.alertWindows.contract), "ok");
  assert.equal(contractDaysLabel(-6), "หมดแล้ว 6 วัน");
  assert.equal(contractDaysLabel(0), "หมดอายุวันนี้");
  assert.equal(contractDaysLabel(172), "เหลือ 172 วัน");
});

test("timelineTicks: ขีดต้นเดือนภายใน 365 วัน เรียงจากเดือนถัดไป", () => {
  const ticks = timelineTicks("2026-10-12");
  assert.equal(ticks[0].label, "พ.ย.");
  assert.equal(ticks.length, 12);
  assert.ok(ticks.every((t, i) => t.percent > 0 && t.percent <= 100 && (i === 0 || t.percent > ticks[i - 1].percent)));
  assert.deepEqual(timelineTicks("ไม่ใช่วันที่"), []);
});
