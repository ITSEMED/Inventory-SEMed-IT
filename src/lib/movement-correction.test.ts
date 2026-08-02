import { test } from "node:test";
import assert from "node:assert/strict";
import { isLatestLiveMovement, assetStateFromMovement, MOVEMENT_CORRECTION_WARNING } from "./movement-correction";

const d = (s: string) => new Date(s);
const row = (id: number, date: string, voided = false) =>
  ({ id, movementDate: d(date), voidedAt: voided ? d("2026-08-01") : null });

// ── รายการที่แก้เป็นรายการล่าสุดหรือเปล่า ────────────────────────────────────

test("isLatestLiveMovement: รายการเดียวในประวัติ = ล่าสุดแน่นอน", () => {
  assert.equal(isLatestLiveMovement(1, [row(1, "2026-07-01")]), true);
});

test("isLatestLiveMovement: มีรายการที่ใหม่กว่า = ห้ามแตะสถานะปัจจุบัน", () => {
  const all = [row(1, "2026-07-01"), row(2, "2026-07-20")];
  assert.equal(isLatestLiveMovement(1, all), false);
  assert.equal(isLatestLiveMovement(2, all), true);
});

test("isLatestLiveMovement: รายการที่ถูกยกเลิกไปแล้วไม่นับว่าใหม่กว่า", () => {
  const all = [row(1, "2026-07-01"), row(2, "2026-07-20", true)];
  assert.equal(isLatestLiveMovement(1, all), true);
});

test("isLatestLiveMovement: วันเดียวกัน ตัดสินด้วย id (คีย์ทีหลัง = ใหม่กว่า)", () => {
  const all = [row(5, "2026-07-01"), row(9, "2026-07-01")];
  assert.equal(isLatestLiveMovement(5, all), false);
  assert.equal(isLatestLiveMovement(9, all), true);
});

test("isLatestLiveMovement: ประวัติว่าง = ไม่ใช่ล่าสุด (ไม่ควรไปคำนวณสถานะจากอากาศ)", () => {
  assert.equal(isLatestLiveMovement(1, []), false);
});

// ── สถานะปัจจุบันที่ควรเป็น หลังลงรายการที่ถูกต้อง ──────────────────────────

test("assetStateFromMovement: จ่ายออกให้พนักงาน → active + มีผู้ถือครอง", () => {
  const s = assetStateFromMovement({ movementType: "assign", toEmployeeId: 7, toDepartmentId: 3, toLocation: "อาคาร 115" });
  assert.deepEqual(s, { status: "active", assignedTo: 7, departmentId: 3, location: "อาคาร 115" });
});

test("assetStateFromMovement: โอนย้ายทำเหมือนจ่ายออก", () => {
  assert.equal(assetStateFromMovement({ movementType: "transfer", toEmployeeId: 7 }).status, "active");
});

test("assetStateFromMovement: คืนของ → spare และล้างผู้ถือครอง", () => {
  const s = assetStateFromMovement({ movementType: "return", toLocation: "คลัง IT" });
  assert.equal(s.status, "spare");
  assert.equal(s.assignedTo, null);
  assert.equal(s.location, "คลัง IT");
});

test("assetStateFromMovement: ส่งซ่อม/รับคืนจากซ่อม/ปลดระวาง", () => {
  assert.equal(assetStateFromMovement({ movementType: "repair_out" }).status, "repair");
  assert.equal(assetStateFromMovement({ movementType: "repair_in" }).status, "active");
  assert.equal(assetStateFromMovement({ movementType: "retire" }).status, "retired");
});

test("assetStateFromMovement: รับเข้าคลัง → spare ไม่มีเจ้าของ", () => {
  const s = assetStateFromMovement({ movementType: "receive" });
  assert.equal(s.status, "spare");
  assert.equal(s.assignedTo, null);
});

test("assetStateFromMovement: จ่ายออกโดยพิมพ์ชื่อผู้เบิกเอง ยัง active แต่ไม่มี FK ผู้ถือครอง", () => {
  const s = assetStateFromMovement({ movementType: "assign", toEmployeeId: null, toDepartmentId: 4 });
  assert.equal(s.status, "active");
  assert.equal(s.assignedTo, null);
  assert.equal(s.departmentId, 4);
});

test("ข้อความเตือนตอนแก้รายการเก่าต้องบอกว่าสถานะปัจจุบันไม่ถูกแตะ", () => {
  assert.match(MOVEMENT_CORRECTION_WARNING, /สถานะปัจจุบัน/);
});
