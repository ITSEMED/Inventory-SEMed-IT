import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rollupRequestStatus, suggestIssueMode, nextLineNo, validateItems, issuedProgress,
  issuedQtyProgress, isPartiallyIssued, outstandingQty, pendingReason, outstandingSummary, outstandingAcrossRequests,
} from "./procurement";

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

// ── ของค้างจ่าย ─────────────────────────────────────────────────────────────

test("outstandingQty: จ่ายครบ/ตัดออก = ไม่ค้าง", () => {
  assert.equal(outstandingQty(qi("issued", 3, 3)), 0);
  assert.equal(outstandingQty(qi("cancelled", 3, 0)), 0, "ตัดออกแล้วไม่ต้องทวง");
  assert.equal(outstandingQty(qi("pending", 3, 0)), 3);
  assert.equal(outstandingQty(qi("awaiting_stock", 3, 1)), 2);
});

test("pendingReason: แยกคนที่ต้องลงมือ — IT กดจ่าย vs รอร้านส่ง", () => {
  assert.equal(pendingReason(qi("pending", 2, 0)), "ready");
  assert.equal(pendingReason(qi("awaiting_stock", 2, 1)), "awaiting_stock");
  assert.equal(pendingReason(qi("issued", 2, 2)), null);
});

test("outstandingSummary: นับชิ้นค้างแยกตามสาเหตุ", () => {
  const s = outstandingSummary([
    qi("pending", 3, 0),          // รอ IT 3
    qi("awaiting_stock", 5, 1),   // รอของ 4
    qi("issued", 2, 2),           // จบแล้ว
    qi("cancelled", 9, 0),        // ตัดออก
  ]);
  assert.deepEqual(s, { qty: 7, lines: 2, ready: 3, awaitingStock: 4 });
});

test("outstandingAcrossRequests: ใบที่ปิดแล้วไม่นับ ต่อให้มีรายการค้างค้างอยู่", () => {
  const now = new Date("2026-08-03T00:00:00.000Z");
  const r = outstandingAcrossRequests([
    { status: "requested", items: [qi("pending", 2, 0)] },
    { status: "ordered", items: [qi("awaiting_stock", 5, 1)] },
    // ยกเลิกแล้วแต่รายการยังค้าง — เคสนี้เกิดจริงและเคยทำให้ตัวเลขบวมโดยไม่มีใครสังเกต
    { status: "cancelled", items: [qi("pending", 99, 0)] },
    { status: "issued", items: [qi("issued", 4, 4)] },
  ], now);
  assert.deepEqual(r, { qty: 6, requests: 2, overdueRequests: 0 });
});

test("outstandingAcrossRequests: นับใบที่เลยวันที่ต้องการแล้วยังค้าง", () => {
  const now = new Date("2026-08-03T00:00:00.000Z");
  const r = outstandingAcrossRequests([
    { status: "requested", neededByDate: "2026-08-01", items: [qi("pending", 1, 0)] },
    { status: "requested", neededByDate: "2026-08-03", items: [qi("pending", 1, 0)] }, // วันนี้ ยังไม่เลย
    { status: "requested", neededByDate: "2026-09-01", items: [qi("pending", 1, 0)] },
    { status: "requested", neededByDate: null, items: [qi("pending", 1, 0)] },
  ], now);
  assert.equal(r.overdueRequests, 1);
  assert.equal(r.requests, 4);
});
