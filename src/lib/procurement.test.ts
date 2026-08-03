import { test } from "node:test";
import assert from "node:assert/strict";
import { rollupRequestStatus, suggestIssueMode, nextLineNo, validateItems, issuedProgress, issuedQtyProgress, isPartiallyIssued } from "./procurement";

const it = (status: "pending" | "awaiting_stock" | "issued" | "cancelled") => ({ status });

test("rollupRequestStatus: ทุกอันจ่ายแล้ว → issued", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("issued")]), "issued");
});

test("rollupRequestStatus: จ่าย + ตัดออก ปนกัน → issued", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("cancelled")]), "issued");
});

test("rollupRequestStatus: ตัดออกล้วน → cancelled", () => {
  assert.equal(rollupRequestStatus([it("cancelled"), it("cancelled")]), "cancelled");
});

test("rollupRequestStatus: ยังมี pending → คงสถานะเดิม", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("pending")]), null);
});

test("rollupRequestStatus: ยังมี awaiting_stock → คงสถานะเดิม", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("awaiting_stock")]), null);
});

test("rollupRequestStatus: ใบว่าง → คงสถานะเดิม", () => {
  assert.equal(rollupRequestStatus([]), null);
});

test("suggestIssueMode: ไม่ผูกคลัง → direct_asset", () => {
  assert.equal(suggestIssueMode({ stockItemId: null }, null), "direct_asset");
});

test("suggestIssueMode: ผูกคลัง + แปลงเป็น asset ได้ → internal", () => {
  assert.equal(suggestIssueMode({ stockItemId: 5 }, { canConvertToAsset: true, onHand: 3 }), "internal");
});

test("suggestIssueMode: ผูกคลัง + ของหมด ยังเสนอ internal (dialog เตือนเอง)", () => {
  assert.equal(suggestIssueMode({ stockItemId: 5 }, { canConvertToAsset: true, onHand: 0 }), "internal");
});

test("suggestIssueMode: ผูกคลัง + แปลงเป็น asset ไม่ได้ → consumable", () => {
  assert.equal(suggestIssueMode({ stockItemId: 5 }, { canConvertToAsset: false, onHand: 9 }), "consumable");
});

test("nextLineNo: ต่อจากเลขสูงสุด ไม่ซ้ำแม้ลบตรงกลาง", () => {
  assert.equal(nextLineNo([]), 1);
  assert.equal(nextLineNo([{ lineNo: 1 }, { lineNo: 3 }]), 4);
});

test("validateItems: ต้องมีอย่างน้อย 1 รายการ", () => {
  assert.equal(typeof validateItems([]), "string");
});

test("validateItems: ชื่อของว่างไม่ผ่าน / จำนวน 0 ไม่ผ่าน", () => {
  assert.equal(typeof validateItems([{ itemDescription: "  ", quantity: 1 }]), "string");
  assert.equal(typeof validateItems([{ itemDescription: "เมาส์", quantity: 0 }]), "string");
});

test("validateItems: ข้อมูลครบ → null", () => {
  assert.equal(validateItems([{ itemDescription: "เมาส์", quantity: 2 }]), null);
});

test("issuedProgress: นับเฉพาะที่จ่ายแล้ว จากทั้งหมดที่ไม่ถูกตัดออก", () => {
  assert.deepEqual(issuedProgress([it("issued"), it("pending"), it("cancelled")]), { done: 1, total: 2 });
});

// ── จ่ายบางส่วน (ขอ 2 จ่าย 1 อีกชิ้นรอของ) ──────────────────────────────────

const qi = (status: Parameters<typeof it>[0], quantity: number, issuedQty: number) => ({ status, quantity, issuedQty });

test("issuedQtyProgress: นับเป็นชิ้น ไม่ใช่เป็นรายการ", () => {
  assert.deepEqual(issuedQtyProgress([qi("awaiting_stock", 2, 1), qi("issued", 3, 3)]), { done: 4, total: 5 });
});

test("issuedQtyProgress: ตัดออกไม่ถูกนับทั้งตัวตั้งและตัวหาร", () => {
  assert.deepEqual(issuedQtyProgress([qi("issued", 2, 2), qi("cancelled", 9, 0)]), { done: 2, total: 2 });
});

test("issuedQtyProgress: issuedQty เพี้ยนเกิน quantity ถูก clamp", () => {
  assert.deepEqual(issuedQtyProgress([qi("issued", 2, 7)]), { done: 2, total: 2 });
});

test("isPartiallyIssued: จ่ายบางส่วนเท่านั้นที่นับ", () => {
  assert.equal(isPartiallyIssued(qi("awaiting_stock", 2, 1)), true);
  assert.equal(isPartiallyIssued(qi("pending", 2, 0)), false, "ยังไม่ได้เริ่มจ่าย ไม่ใช่จ่ายบางส่วน");
  assert.equal(isPartiallyIssued(qi("issued", 2, 2)), false, "จ่ายครบแล้ว");
  assert.equal(isPartiallyIssued(qi("cancelled", 2, 1)), false, "ตัดออกแล้วไม่ต้องทวง");
});

test("rollupRequestStatus: บรรทัดที่จ่ายไม่ครบเป็น awaiting_stock → ใบยังไม่ปิด", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("awaiting_stock")]), null);
});
