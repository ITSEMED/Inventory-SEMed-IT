import { test } from "node:test";
import assert from "node:assert/strict";
import { isLatestLiveMovement, assetStateFromMovement, latestLiveAfterRemoval, MOVEMENT_CORRECTION_WARNING } from "./movement-correction";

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

// ── ลบรายการจริง (ข้อมูลทดสอบของแอดมิน) — ต้องย้อนสถานะตามรายการที่เหลือ ──────

const mrow = (id: number, date: string, type: "assign" | "return" | "receive" | "repair_out", voided = false) =>
  ({ id, movementDate: d(date), voidedAt: voided ? d("2026-08-01") : null, movementType: type } as const);

test("latestLiveAfterRemoval: ลบรายการล่าสุด → ได้รายการก่อนหน้าเป็นตัวกำหนดสถานะ", () => {
  const all = [mrow(1, "2026-07-01", "receive"), mrow(2, "2026-07-10", "assign")];
  const next = latestLiveAfterRemoval(2, all);
  assert.equal(next?.id, 1);
});

test("latestLiveAfterRemoval: ลบรายการเก่า → ตัวล่าสุดยังเป็นตัวเดิม (สถานะไม่ต้องขยับ)", () => {
  const all = [mrow(1, "2026-07-01", "receive"), mrow(2, "2026-07-10", "assign")];
  assert.equal(latestLiveAfterRemoval(1, all)?.id, 2);
});

test("latestLiveAfterRemoval: ลบแถวสุดท้ายที่เหลือ → null (ไม่มีอะไรกำหนดสถานะแล้ว)", () => {
  assert.equal(latestLiveAfterRemoval(1, [mrow(1, "2026-07-01", "receive")]), null);
});

test("latestLiveAfterRemoval: ข้ามแถวที่ถูก void ไปแล้ว — void ไม่ใช่ตัวกำหนดสถานะ", () => {
  const all = [mrow(1, "2026-07-01", "receive"), mrow(2, "2026-07-20", "assign", true), mrow(3, "2026-07-10", "return")];
  assert.equal(latestLiveAfterRemoval(99, all)?.id, 3);
});

test("latestLiveAfterRemoval: วันเดียวกัน → ใช้ id ที่มากกว่าเป็นตัวล่าสุด (ลำดับที่คีย์เข้ามา)", () => {
  const all = [mrow(5, "2026-07-01", "receive"), mrow(9, "2026-07-01", "assign")];
  assert.equal(latestLiveAfterRemoval(99, all)?.id, 9);
});

test("ลบแล้วสถานะต้องมาจากรายการที่เหลือจริง ไม่ใช่ค้างค่าเดิม (เคสที่ฟีเจอร์นี้เกิดมาแก้)", () => {
  // แอดมินทดสอบระบบ: receive → assign แล้วอยากลบ assign ทิ้ง เครื่องต้องกลับเป็น spare
  const all = [mrow(1, "2026-07-01", "receive"), mrow(2, "2026-07-10", "assign")];
  const next = latestLiveAfterRemoval(2, all)!;
  assert.equal(assetStateFromMovement(next).status, "spare");
  assert.equal(assetStateFromMovement(next).assignedTo, null);
});

test("ย้ายที่ตั้ง (relocate) ไม่นับเป็นรายการที่กำหนดสถานะ", () => {
  const rows = [
    { id: 1, movementDate: new Date("2026-10-01"), voidedAt: null, movementType: "assign" as const, toEmployeeId: 7 },
    { id: 2, movementDate: new Date("2026-10-05"), voidedAt: null, movementType: "relocate" as const },
  ];
  assert.equal(isLatestLiveMovement(1, rows), true);
  assert.equal(isLatestLiveMovement(2, rows), false);
  assert.equal(latestLiveAfterRemoval(99, rows)?.id, 1);
});
