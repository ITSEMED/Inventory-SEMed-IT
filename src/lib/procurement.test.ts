import { test } from "node:test";
import assert from "node:assert/strict";
import { rollupRequestStatus, suggestIssueMode, nextLineNo, validateItems, issuedProgress } from "./procurement";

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
