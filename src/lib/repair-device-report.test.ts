import { test } from "node:test";
import assert from "node:assert/strict";
import { daysBetween, matchesDeviceFocus, rankDevices, repairDays, spanLabel, summarizeDevice, type DeviceListItem, type DeviceTicket } from "./repair-device-report";

function ticket(seq: number, startDay: string, over: Partial<DeviceTicket> = {}): DeviceTicket {
  return {
    seq, no: `RP-${seq}`, href: "#", type: "repair", typeLabel: "ส่งซ่อมนอก", symptom: null, resolution: null, vendor: null, cost: null,
    status: "returned", statusLabel: "รับคืนแล้ว", returned: true, outcome: null, startDay, startLabel: startDay, endDay: null, endLabel: null, ...over,
  };
}
const TICKETS = [
  ticket(1, "2025-11-04", { type: "internal", cost: 450, endDay: "2025-11-06" }),
  ticket(2, "2026-02-17", { cost: 2890, endDay: "2026-02-25" }),
  ticket(3, "2026-05-09", { cost: 3600, endDay: "2026-05-20" }),
  ticket(4, "2026-08-30", { type: "claim", cost: 0, endDay: "2026-09-02" }),
  ticket(5, "2026-10-01", { status: "in_progress", statusLabel: "กำลังซ่อม", returned: false }),
];

test("daysBetween: ข้ามเดือน ข้ามปี และค่าติดลบเมื่อวันที่กลับด้าน", () => {
  assert.equal(daysBetween("2026-08-25", "2026-09-15"), 21);
  assert.equal(daysBetween("2025-12-31", "2026-01-01"), 1);
  assert.equal(daysBetween("2026-08-24", "2026-07-06"), -49);
});

test("spanLabel: วันเดียวกัน · วัน · เดือน (ทิ้งเศษน้อยกว่า 5 วัน) · ปี", () => {
  assert.equal(spanLabel(0), "วันเดียวกัน");
  assert.equal(spanLabel(12), "12 วัน");
  assert.equal(spanLabel(113), "3 เดือน 23 วัน");
  assert.equal(spanLabel(62), "2 เดือน");
  assert.equal(spanLabel(548), "1.5 ปี");
  assert.equal(spanLabel(365), "1 ปี");
});

test("repairDays: ยังไม่รับคืน หรือวันรับคืนอยู่ก่อนวันส่งซ่อม = ไม่แสดงเวลาที่ใช้", () => {
  assert.equal(repairDays(TICKETS[1]), 8);
  assert.equal(repairDays(TICKETS[4]), null);
  assert.equal(repairDays({ startDay: "2026-08-24", endDay: "2026-07-06" }), null);
  assert.equal(repairDays({ startDay: "2026-08-25", endDay: "2026-08-25" }), 0);
});

test("สรุปเครื่อง: จบแล้ว/ยังไม่จบ/เคลม/ค่าซ่อม และระยะห่างเฉลี่ย", () => {
  const s = summarizeDevice(TICKETS);
  assert.deepEqual([s.n, s.returned, s.open, s.claims], [5, 4, 1, 1]);
  assert.equal(s.cost, 6940);
  assert.equal(s.costedCount, 3);
  assert.equal(s.first?.seq, 1);
  assert.equal(s.last?.seq, 5);
  assert.equal(s.avgGapDays, Math.round(daysBetween("2025-11-04", "2026-10-01") / 4));
});

test("ซ่อมครั้งแรกดูจากวันส่งซ่อม ไม่ใช่ลำดับเปิดใบ (ใบที่คีย์ย้อนหลัง)", () => {
  const s = summarizeDevice([ticket(1, "2026-08-24"), ticket(2, "2026-07-06")]);
  assert.equal(s.first?.seq, 2);
  assert.equal(s.last?.seq, 1);
});

test("มีครั้งเดียวหรือไม่มีเลย: ไม่มีระยะห่างเฉลี่ย", () => {
  assert.equal(summarizeDevice([ticket(1, "2026-08-24")]).avgGapDays, null);
  const none = summarizeDevice([]);
  assert.deepEqual([none.n, none.first, none.last, none.avgGapDays], [0, null, null, null]);
});

test("ตัวกรองเส้นเวลา: จำนวนที่ได้ตรงกับตัวเลขในแฟ้มเครื่อง", () => {
  const s = summarizeDevice(TICKETS);
  const count = (f: Parameters<typeof matchesDeviceFocus>[1]) => TICKETS.filter((t) => matchesDeviceFocus(t, f)).length;
  assert.equal(count("returned"), s.returned);
  assert.equal(count("open"), s.open);
  assert.equal(count("claim"), s.claims);
  assert.equal(count("costed"), s.costedCount);
  assert.equal(count(null), s.n);
});

test("จัดอันดับเครื่อง: ซ่อมบ่อยสุดก่อน เสมอกันดูค่าซ่อม · ค้นด้วย S/N และชื่อผู้ใช้ได้", () => {
  const d = (id: number, repairs: number, cost: number, over: Partial<DeviceListItem> = {}): DeviceListItem =>
    ({ id, assetId: String(1000 + id), label: `เครื่อง ${id}`, category: "เครื่องพิมพ์", user: null, serialNo: null, repairs, cost, ...over });
  const list = [d(1, 1, 500), d(2, 2, 100), d(3, 1, 3500, { serialNo: "SN-XYZ" }), d(4, 1, 500, { user: "สมชาย" })];
  assert.deepEqual(rankDevices(list, "").map((x) => x.id), [2, 3, 1, 4]);
  assert.deepEqual(rankDevices(list, "sn-xyz").map((x) => x.id), [3]);
  assert.deepEqual(rankDevices(list, " สมชาย ").map((x) => x.id), [4]);
  assert.equal(rankDevices(list, "ไม่มี").length, 0);
});

test("summarizeDevice: ใบช่างเข้าหน้างานนับเป็นครั้งซ่อมและรวมค่าใช้จ่าย แต่ไม่นับเป็นเคลม", () => {
  const withVisit = [...TICKETS, ticket(6, "2026-10-05", { type: "visit", typeLabel: "ช่างเข้าหน้างาน", status: "completed", cost: 1500, endDay: "2026-10-06" })];
  const s = summarizeDevice(withVisit);
  assert.equal(s.n, 6);
  assert.equal(s.returned, 5);
  assert.equal(s.claims, 1);
  assert.equal(s.cost, 450 + 2890 + 3600 + 1500);
  assert.equal(s.last?.seq, 6);
});
