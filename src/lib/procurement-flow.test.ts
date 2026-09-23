import { test } from "node:test";
import assert from "node:assert/strict";
import { procurementStamp, buildProcSteps, procItemSummary } from "./procurement-flow";

const NOW = new Date("2026-08-02T10:00:00");
const ME = "itsemed@semed.co.th";

// ── บันทึกเวลาตอนเปลี่ยนสถานะ ───────────────────────────────────────────────
// บั๊กจริง: ดรอปดาวน์เรียก setProcStatus ที่ update แค่ status → verified_at เป็น 0 ทั้งตาราง

test("เข้าสถานะ 'ตรวจของชำรุด' ครั้งแรก ต้องบันทึกเวลาและคนทำ", () => {
  const s = procurementStamp("verified", {}, NOW, ME);
  assert.deepEqual(s, { verifiedAt: NOW, verifiedByEmail: ME });
});

test("approved/ordered ไม่มีทางตั้งได้แล้ว — ไม่เขียนเวลาอะไรเพิ่ม (สั่งซื้ออยู่นอกระบบ)", () => {
  assert.deepEqual(procurementStamp("approved", {}, NOW, ME), {});
  assert.deepEqual(procurementStamp("ordered", {}, NOW, ME), {});
});

test("กลับไปกลับมาต้องไม่รีเซ็ตเวลาที่เคยตรวจจริง", () => {
  const already = new Date("2026-07-20T09:00:00");
  assert.deepEqual(procurementStamp("verified", { verifiedAt: already }, NOW, ME), {});
});

test("ย้อนกลับไป 'รอดำเนินการ' ไม่ลบเวลาเดิมทิ้ง — มันเกิดขึ้นจริงไปแล้ว", () => {
  assert.deepEqual(procurementStamp("requested", { verifiedAt: new Date() }, NOW, ME), {});
});

test("ไม่มีอีเมลผู้ทำก็ยังบันทึกเวลาได้ (cron/ระบบ)", () => {
  assert.deepEqual(procurementStamp("verified", {}, NOW, null), { verifiedAt: NOW, verifiedByEmail: null });
});

// ── ขั้นบนตัวติดตาม (ขั้น "รอของเข้า" มีเฉพาะใบที่เคยรอของ) ─────────────────

type St = Parameters<typeof buildProcSteps>[0]["status"];
type It = Parameters<typeof buildProcSteps>[1];
const steps = (status: St, items: It = []) => buildProcSteps({ status }, items);
const states = (status: St, items: It = []) => steps(status, items).map((s) => s.state);
const pending = [{ status: "pending" as const, quantity: 1, issuedQty: 0 }];
const waiting = [{ status: "awaiting_stock" as const, quantity: 2, issuedQty: 0 }];

test("ใบใหม่: ส่งแล้ว → กำลังรอ IT พิจารณา (ไม่มีขั้นรอของเพราะไม่เคยรอ)", () => {
  assert.deepEqual(steps("requested", pending).map((s) => s.key), ["requested", "review", "issued"]);
  assert.deepEqual(states("requested", pending), ["done", "active", "todo"]);
});

test("ตรวจของชำรุด: ป้ายขั้นเปลี่ยนเป็นตรวจของชำรุด ยังกำลังรอ IT", () => {
  const s = steps("verified", pending);
  assert.equal(s[1].label, "ตรวจของชำรุด");
  assert.deepEqual(s.map((x) => x.state), ["done", "active", "todo"]);
});

test("ของหมด: มีขั้นรอของเข้าและกำลังรออยู่ที่ขั้นนั้น", () => {
  assert.deepEqual(steps("requested", waiting).map((s) => s.key), ["requested", "review", "awaiting", "issued"]);
  assert.deepEqual(states("requested", waiting), ["done", "done", "active", "todo"]);
});

test("สถานะเก่า approved/ordered/received ต้องไม่ทำให้ใบหาย — ไปอยู่ที่รอของเข้า", () => {
  assert.deepEqual(states("ordered", waiting), states("requested", waiting));
  assert.deepEqual(states("approved"), ["done", "done", "active", "todo"]);
});

test("จ่ายแล้ว = ครบทุกขั้น (รวมขั้นรอของถ้าเคยรอ)", () => {
  assert.deepEqual(states("issued", [{ status: "issued", quantity: 1, issuedQty: 1 }]), ["done", "done", "done"]);
  assert.deepEqual(states("issued", [{ status: "issued", quantity: 2, issuedQty: 2 }, { status: "awaiting_stock", quantity: 0, issuedQty: 0 }]),
    ["done", "done", "done", "done"]);
});

test("ไม่อนุมัติ/ยกเลิก = หยุดที่ขั้นพิจารณา ไม่มีขั้นไหนกำลังรอ", () => {
  assert.deepEqual(states("rejected"), ["done", "done", "todo"]);
  assert.deepEqual(states("cancelled"), ["done", "done", "todo"]);
});

// ── สรุปความคืบหน้ารายรายการ ────────────────────────────────────────────────
// ใบเดียวมีหลายรายการเป็นเรื่องปกติ (2 จาก 6 ใบในระบบจริง) ป้ายสถานะใบเดียวบอกไม่ได้

test("สรุปนับเฉพาะรายการที่ยังอยู่ในใบ — ที่ตัดออกไม่ควรทำให้ดูเหมือนงานยังไม่เสร็จ", () => {
  const s = procItemSummary([
    { status: "issued" }, { status: "issued" },
    { status: "pending" }, { status: "awaiting_stock" }, { status: "cancelled" },
  ]);
  assert.equal(s.total, 4);
  assert.equal(s.issued, 2);
  assert.equal(s.awaitingStock, 1);
  assert.equal(s.cancelled, 1);
  assert.equal(s.pct, 50);
});

test("ทุกรายการถูกตัดออกหมด = ไม่มีอะไรให้วัด ต้องไม่หารด้วยศูนย์", () => {
  const s = procItemSummary([{ status: "cancelled" }]);
  assert.equal(s.total, 0);
  assert.equal(s.pct, 0);
});

test("ใบไม่มีรายการเลยต้องไม่พัง", () => {
  assert.equal(procItemSummary([]).total, 0);
});

test("จ่ายครบทุกรายการ = 100%", () => {
  assert.equal(procItemSummary([{ status: "issued" }, { status: "issued" }]).pct, 100);
});

// ── จ่ายบางส่วน ─────────────────────────────────────────────────────────────
// "ขอ 2 มีของจ่าย 1 อีกชิ้นรอของ" — เคสที่เกิดจริงและเดิมทำไม่ได้เลย

test("นับเป็นชิ้น: ขอ 2 จ่าย 1 = 50% ไม่ใช่ 0%", () => {
  const s = procItemSummary([{ status: "awaiting_stock", quantity: 2, issuedQty: 1 }]);
  assert.equal(s.qtyIssued, 1);
  assert.equal(s.qtyTotal, 2);
  assert.equal(s.pct, 50);
});

test("นับเป็นชิ้นละเอียดกว่านับเป็นรายการ — 2 บรรทัดละ 5 ชิ้น จ่ายไป 9 ต้องไม่ขึ้น 50%", () => {
  const s = procItemSummary([
    { status: "issued", quantity: 5, issuedQty: 5 },
    { status: "awaiting_stock", quantity: 5, issuedQty: 4 },
  ]);
  assert.equal(s.issued, 1); // นับเป็นรายการยังได้ 1 จาก 2
  assert.equal(s.qtyIssued, 9);
  assert.equal(s.pct, 90);
});

test("แถวเก่าที่ไม่มี issuedQty: issued ถือว่าจ่ายเต็มจำนวน", () => {
  const s = procItemSummary([{ status: "issued", quantity: 3 }]);
  assert.equal(s.qtyIssued, 3);
  assert.equal(s.pct, 100);
});

test("issuedQty ที่เกิน quantity (ข้อมูลเพี้ยน) ต้องไม่ทำให้เกิน 100%", () => {
  const s = procItemSummary([{ status: "issued", quantity: 2, issuedQty: 5 }]);
  assert.equal(s.qtyIssued, 2);
  assert.equal(s.pct, 100);
});

test("รายการที่ตัดออกไม่ถูกนับทั้งตัวตั้งและตัวหารของจำนวนชิ้น", () => {
  const s = procItemSummary([
    { status: "issued", quantity: 2, issuedQty: 2 },
    { status: "cancelled", quantity: 10, issuedQty: 0 },
  ]);
  assert.equal(s.qtyTotal, 2);
  assert.equal(s.pct, 100);
});
