import { test } from "node:test";
import assert from "node:assert/strict";
import {
  itemStatusAfterIssue,
  rollupRequestStatus, procColumnOf, procFilterCounts, suggestIssueMode, nextLineNo, validateItems, issuedProgress,
  issuedQtyProgress, isPartiallyIssued, outstandingQty, pendingReason, outstandingSummary, outstandingAcrossRequests,
  lineIssueState, issuableNowQty, prepList, procItemActionBlockReason, procFilterTab, matchesProcFilter,
} from "./procurement";

const it = (status: "pending" | "awaiting_stock" | "issued" | "cancelled" | "rejected") => ({ status });

test("rollupRequestStatus: ทุกอันจ่ายแล้ว → issued", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("issued")]), "issued");
});

test("rollupRequestStatus: จ่าย + ตัดออก ปนกัน → issued", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("cancelled")]), "issued");
});

test("rollupRequestStatus: ตัดออกล้วน → cancelled", () => {
  assert.equal(rollupRequestStatus([it("cancelled"), it("cancelled")]), "cancelled");
});

test("rollupRequestStatus: ไม่อนุมัติทุกรายการ → ใบเป็น 'ไม่อนุมัติ' ไม่ใช่ 'ยกเลิก'", () => {
  assert.equal(rollupRequestStatus([it("rejected"), it("rejected")]), "rejected");
  assert.equal(rollupRequestStatus([it("rejected"), it("cancelled")]), "rejected");
});

test("rollupRequestStatus: จ่ายบางรายการ + ไม่อนุมัติบางรายการ → จ่ายแล้ว", () => {
  assert.equal(rollupRequestStatus([it("issued"), it("rejected")]), "issued");
});

test("rollupRequestStatus: จ่ายไปบางส่วนแล้วถูกยกเลิก/ตัดส่วนที่เหลือ → ใบเป็นจ่ายแล้ว เพราะของออกไปจริง", () => {
  assert.equal(rollupRequestStatus([{ status: "cancelled", issuedQty: 2 }, { status: "rejected", issuedQty: 0 }]), "issued");
  assert.equal(rollupRequestStatus([{ status: "cancelled", issuedQty: 1 }, { status: "cancelled", issuedQty: 0 }]), "issued");
  assert.equal(rollupRequestStatus([{ status: "cancelled", issuedQty: 0 }, { status: "rejected", issuedQty: 0 }]), "rejected");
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

// ── คอลัมน์ของใบ (แหล่งเดียวของบอร์ด/แท็บ/การ์ด) ────────────────────────────
const ci = (status: "pending" | "awaiting_stock" | "issued" | "cancelled" | "rejected", quantity = 1, issuedQty = 0) => ({ status, quantity, issuedQty });

test("procColumnOf: ใบใหม่มีรายการรอตัดสิน → รอพิจารณา / ตรวจของชำรุด", () => {
  assert.equal(procColumnOf("requested", [ci("pending")]), "requested");
  assert.equal(procColumnOf("verified", [ci("pending")]), "verified");
});

test("procColumnOf: รายการที่ยังค้างเป็นรอของเข้าทั้งหมด → รอของเข้า", () => {
  assert.equal(procColumnOf("requested", [ci("issued", 1, 1), ci("awaiting_stock", 2)]), "awaiting");
  assert.equal(procColumnOf("verified", [ci("awaiting_stock"), ci("rejected")]), "awaiting");
});

test("procColumnOf: มีทั้งรอตัดสินและรอของ → ยังอยู่ที่ IT (มีงานให้ลงมือ)", () => {
  assert.equal(procColumnOf("requested", [ci("pending"), ci("awaiting_stock")]), "requested");
});

test("procColumnOf: ใบปิดแล้วไม่สนรายการ", () => {
  assert.equal(procColumnOf("issued", [ci("awaiting_stock")]), "issued");
  assert.equal(procColumnOf("rejected"), "rejected");
  assert.equal(procColumnOf("cancelled"), "rejected");
});

test("procColumnOf: สถานะเก่า ordered/approved ไม่หายจากบอร์ด", () => {
  assert.equal(procColumnOf("ordered"), "awaiting");
  assert.equal(procColumnOf("approved", [ci("pending")]), "requested");
});

test("ไม่อนุมัติไม่นับเป็นของค้าง และไม่นับเป็นตัวหาร", () => {
  assert.deepEqual(outstandingSummary([qi("rejected", 5, 0), qi("pending", 1, 0)]), { qty: 1, lines: 1, ready: 1, awaitingStock: 0 });
  assert.deepEqual(issuedProgress([it("issued"), it("rejected")]), { done: 1, total: 1 });
});

test("procFilterCounts: นับจากกติกาเดียวกับ procColumnOf + เลยวันที่ต้องการ", () => {
  const now = new Date("2026-08-03T00:00:00");
  const c = procFilterCounts([
    { status: "requested", neededByDate: "2026-08-01", items: [ci("pending")] },
    { status: "verified", items: [ci("awaiting_stock")] },
    { status: "issued", neededByDate: "2026-07-01", items: [ci("issued", 1, 1)] }, // ปิดแล้ว ไม่นับว่าเลย
  ], now);
  assert.equal(c.requested, 1);
  assert.equal(c.awaiting, 1);
  assert.equal(c.verified, 0);
  assert.equal(c.overdue, 1);
  assert.equal(c.pending, 2);
  assert.equal(c.open, 2);
  assert.equal(c.closed, 1);
});

test("procFilterTab + แท็บ ต้องทำ/ปิดแล้ว: ใบที่ปิดแล้วไม่โผล่ในแท็บต้องทำ", () => {
  assert.equal(procFilterTab("open"), "open");
  assert.equal(procFilterTab("requested"), "open");
  assert.equal(procFilterTab("pending"), "open");
  assert.equal(procFilterTab("overdue"), "open");
  assert.equal(procFilterTab("closed"), "closed");
  assert.equal(procFilterTab("issued"), "closed");
  assert.equal(procFilterTab("rejected"), "closed");
  assert.equal(procFilterTab("all"), "all");
  const done = { status: "cancelled" as const, items: [ci("cancelled")] };
  const live = { status: "requested" as const, items: [ci("pending")] };
  assert.equal(matchesProcFilter(done, "open"), false);
  assert.equal(matchesProcFilter(done, "closed"), true);
  assert.equal(matchesProcFilter(live, "open"), true);
  assert.equal(matchesProcFilter(live, "closed"), false);
});

const line = (status: "pending" | "awaiting_stock" | "issued" | "cancelled" | "rejected", quantity: number, issuedQty: number, stockItemId: number | null = null, itemDescription = "x") =>
  ({ status, quantity, issuedQty, stockItemId, itemDescription });

test("lineIssueState: จ่ายได้ / ของไม่พอ / รอของ / จ่ายครบ / ตัดออก", () => {
  assert.equal(lineIssueState(line("pending", 3, 1), 2), "go");
  assert.equal(lineIssueState(line("pending", 3, 1), 1), "short");
  assert.equal(lineIssueState(line("pending", 3, 1), 0), "short");
  assert.equal(lineIssueState(line("pending", 3, 0), null), "offstock"); // ไม่ผูกคลัง ระบบไม่รู้ยอด — ไม่บอกว่า "จ่ายได้เลย"
  assert.equal(lineIssueState(line("awaiting_stock", 2, 0), 10), "wait");
  assert.equal(lineIssueState(line("issued", 2, 2), 0), "done");
  assert.equal(lineIssueState(line("rejected", 2, 0), 10), "dropped");
});

test("issuableNowQty: นับเฉพาะบรรทัดที่ของในคลังพอ — ของนอกคลังไม่นับ", () => {
  const stock = new Map([[1, 5], [2, 0]]);
  const items = [line("pending", 3, 1, 1), line("pending", 2, 0, 2), line("awaiting_stock", 4, 0, 1), line("pending", 1, 0, null), line("cancelled", 9, 0, 1)];
  assert.equal(issuableNowQty(items, (id) => stock.get(id) ?? null), 2);
});

test("prepList: รวมข้ามใบตามของในคลัง ข้ามใบที่ปิดแล้ว เรียงที่ขาดไว้บน", () => {
  const stock = new Map([[1, 10], [2, 1]]);
  const rows = prepList([
    { status: "requested", items: [line("pending", 2, 0, 1, "เมาส์"), line("pending", 2, 0, 2, "SSD")] },
    { status: "verified", items: [line("pending", 3, 1, 1, "เมาส์ M190"), line("pending", 1, 0, null, "สายพิเศษ"), line("issued", 5, 5, 2, "SSD")] },
    { status: "issued", items: [line("pending", 9, 0, 2, "SSD")] },
  ], (id) => stock.get(id) ?? null);
  assert.deepEqual(rows.map((r) => [r.name, r.need, r.requests, r.onHand, r.short]), [
    ["SSD", 2, 1, 1, 1],
    ["เมาส์", 4, 2, 10, 0],
    ["สายพิเศษ", 1, 1, null, 0],
  ]);
});

test("itemStatusAfterIssue: จ่ายครบ → จ่ายแล้ว ไม่ว่าของในคลังเหลือเท่าไร", () => {
  assert.equal(itemStatusAfterIssue(3, 3, 0), "issued");
  assert.equal(itemStatusAfterIssue(3, 3, null), "issued");
});
test("itemStatusAfterIssue: จ่ายไม่ครบแต่ของในคลังยังมี → รอจ่ายต่อ ไม่ใช่รอของเข้า", () => {
  assert.equal(itemStatusAfterIssue(2, 3, 3), "pending");
});
test("itemStatusAfterIssue: จ่ายไม่ครบและของในคลังหมด → รอของเข้า", () => {
  assert.equal(itemStatusAfterIssue(1, 3, 0), "awaiting_stock");
});
test("itemStatusAfterIssue: จ่ายไม่ครบแบบไม่ตัดคลัง (ออกเลขครุภัณฑ์ทีละเครื่อง) → รอจ่ายต่อ", () => {
  assert.equal(itemStatusAfterIssue(1, 2, null), "pending");
});

test("procItemActionBlockReason: open item on open request -> allowed", () => {
  for (const s of ["requested", "verified"] as const) {
    assert.equal(procItemActionBlockReason({ status: "pending" }, { status: s, deletedAt: null }), null);
    assert.equal(procItemActionBlockReason({ status: "awaiting_stock" }, { status: s, deletedAt: null }), null);
  }
});

test("procItemActionBlockReason: rejected/cancelled/issued item or closed/deleted request -> blocked", () => {
  const open = { status: "requested" as const, deletedAt: null };
  assert.ok(procItemActionBlockReason({ status: "rejected" }, open));
  assert.ok(procItemActionBlockReason({ status: "cancelled" }, open));
  assert.ok(procItemActionBlockReason({ status: "issued" }, open));
  for (const s of ["cancelled", "rejected", "issued"] as const) {
    assert.ok(procItemActionBlockReason({ status: "pending" }, { status: s, deletedAt: null }), s);
  }
  assert.ok(procItemActionBlockReason({ status: "pending" }, { status: "requested", deletedAt: new Date() }));
});
