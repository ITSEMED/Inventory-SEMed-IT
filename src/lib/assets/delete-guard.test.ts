import { test } from "node:test";
import assert from "node:assert/strict";
import { blockDeleteReason, type AssetHistoryCounts } from "./delete-guard";

function baseCounts(): AssetHistoryCounts {
  return {
    movements: [{ movementType: "receive", voidedAt: null, hasAttachments: false }],
    assignedTo: null, parentAssetId: null, stockOrigin: false,
    inspections: 0, repairTickets: 0, maintenanceVisits: 0, loans: 0, contracts: 0,
    disposals: 0, procurementReplacements: 0, budgetExpenses: 0, licenseInstallations: 0,
    licenseKeys: 0, attachments: 0, components: 0, problemNotes: 0, pmSchedules: 0,
    upsBatteries: 0, upsBatteryReplacements: 0, printerTonerReplacements: 0,
    placements: 0, rackPlacements: 0, switchPorts: 0, connectedPorts: 0, linkedChildren: 0,
  };
}

test("เครื่องที่เพิ่งคีย์ (receive เดียว ไม่มีอะไรอื่นเลย) → ลบได้", () => {
  assert.equal(blockDeleteReason(baseCounts()), null);
});

test("ไม่มี movement เลย (แถวที่นำเข้าจาก Excel ไม่ผ่าน createAsset) → ลบได้เหมือนกัน", () => {
  assert.equal(blockDeleteReason({ ...baseCounts(), movements: [] }), null);
});

test("มี movement มากกว่า 1 แถว → บล็อก", () => {
  const c = { ...baseCounts(), movements: [
    { movementType: "receive", voidedAt: null, hasAttachments: false },
    { movementType: "assign", voidedAt: null, hasAttachments: false },
  ] };
  const reason = blockDeleteReason(c);
  assert.ok(reason);
  assert.match(reason!, /ประวัติเคลื่อนย้าย/);
});

test("movement เดียวแต่ไม่ใช่ receive → บล็อก", () => {
  const c = { ...baseCounts(), movements: [{ movementType: "assign", voidedAt: null, hasAttachments: false }] };
  assert.match(blockDeleteReason(c)!, /มีประวัติใช้งานแล้ว/);
});

test("movement receive เดียวแต่ถูก void แล้ว (แก้ไขประวัติ) → บล็อก", () => {
  const c = { ...baseCounts(), movements: [{ movementType: "receive", voidedAt: new Date(), hasAttachments: false }] };
  assert.match(blockDeleteReason(c)!, /มีประวัติใช้งานแล้ว/);
});

test("movement receive เดียวแต่มีไฟล์แนบ → บล็อก", () => {
  const c = { ...baseCounts(), movements: [{ movementType: "receive", voidedAt: null, hasAttachments: true }] };
  assert.match(blockDeleteReason(c)!, /มีประวัติใช้งานแล้ว/);
});

test("มีผู้ถือครองอยู่ → บล็อก", () => {
  assert.match(blockDeleteReason({ ...baseCounts(), assignedTo: 42 })!, /มีผู้ถือครองอยู่/);
});

test("ผูกกับอุปกรณ์หลักอยู่ → บล็อก พร้อมบอกให้ปลดการผูกก่อน", () => {
  assert.match(blockDeleteReason({ ...baseCounts(), parentAssetId: 7 })!, /ปลดการผูกก่อน/);
});

test("มีอุปกรณ์อื่นผูกอยู่กับมัน (เป็นตัวหลัก) → บล็อก", () => {
  assert.match(blockDeleteReason({ ...baseCounts(), linkedChildren: 1 })!, /มีอุปกรณ์อื่นผูกอยู่กับมัน/);
});

test("แปลงมาจากคลังสินค้า → บล็อก", () => {
  assert.match(blockDeleteReason({ ...baseCounts(), stockOrigin: true })!, /แปลงมาจากคลัง/);
});

for (const key of [
  "inspections", "repairTickets", "maintenanceVisits", "loans", "contracts", "disposals",
  "procurementReplacements", "budgetExpenses", "licenseInstallations", "licenseKeys",
  "attachments", "components", "problemNotes", "pmSchedules", "upsBatteries",
  "upsBatteryReplacements", "printerTonerReplacements", "placements", "rackPlacements",
  "switchPorts", "connectedPorts",
] as const) {
  test(`มี ${key} > 0 → บล็อก`, () => {
    const c = { ...baseCounts(), [key]: 1 };
    const reason = blockDeleteReason(c);
    assert.ok(reason, `${key} ควรบล็อกแต่กลับลบได้`);
    assert.match(reason!, /ปลดระวาง/);
  });
}
