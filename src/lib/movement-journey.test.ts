import { test } from "node:test";
import assert from "node:assert/strict";
import { journeySides, initials, holdSpans, backdatedNote, custodySegments, custodySpanLabel, type JourneyInput } from "./movement-journey";

const base: JourneyInput = { movementType: "assign", movementDate: new Date("2026-07-02") };

// ── ต้นทาง → ปลายทาง ────────────────────────────────────────────────────────

test("จ่ายออกให้พนักงาน: คลัง → คน · แผนก/สถานที่เป็นข้อมูลเสริม", () => {
  const s = journeySides({
    ...base, fromLocation: "คลัง IT",
    toEmployee: { fullName: "สมชาย ใจดี" }, toDepartment: { name: "แผนกสารสนเทศ" }, toLocation: "อาคาร 115 ชั้น 3",
  });
  assert.deepEqual(s.from, { kind: "place", label: "คลัง IT" });
  assert.deepEqual(s.to, { kind: "person", label: "สมชาย ใจดี" });
  assert.deepEqual(s.extras, ["แผนกสารสนเทศ", "อาคาร 115 ชั้น 3"]);
});

test("โอนย้าย: คน → คน — นี่คือข้อมูลที่ระบบเก็บไว้แล้วแต่หน้าจอไม่เคยแสดง", () => {
  const s = journeySides({
    ...base, movementType: "transfer",
    fromEmployee: { fullName: "สมชาย ใจดี" }, toEmployee: { fullName: "ปิยะนุช วงศ์ทอง" },
  });
  assert.deepEqual(s.from, { kind: "person", label: "สมชาย ใจดี" });
  assert.deepEqual(s.to, { kind: "person", label: "ปิยะนุช วงศ์ทอง" });
});

test("ผู้เบิกแบบพิมพ์ชื่อเอง (ไม่มี FK) ก็ต้องขึ้นเป็นคน", () => {
  const s = journeySides({ ...base, recipientName: "คุณหมอวิชัย" });
  assert.deepEqual(s.to, { kind: "person", label: "คุณหมอวิชัย" });
});

test("คืนของ: คน → สถานที่", () => {
  const s = journeySides({
    ...base, movementType: "return", fromEmployee: { fullName: "สมชาย ใจดี" }, toLocation: "คลัง IT",
  });
  assert.deepEqual(s.from, { kind: "person", label: "สมชาย ใจดี" });
  assert.deepEqual(s.to, { kind: "place", label: "คลัง IT" });
});

test("รับเข้าคลัง: ไม่มีต้นทาง — ต้องไม่แต่งขึ้นมาเอง", () => {
  const s = journeySides({ ...base, movementType: "receive", toLocation: "คลัง IT" });
  assert.equal(s.from, null);
  assert.deepEqual(s.to, { kind: "place", label: "คลัง IT" });
});

test("ไม่มีข้อมูลปลายทางเลย (เช่นส่งซ่อมที่ไม่ได้ระบุร้าน) ต้องไม่พัง", () => {
  const s = journeySides({ ...base, movementType: "repair_out", fromEmployee: { fullName: "สมชาย ใจดี" } });
  assert.deepEqual(s.from, { kind: "person", label: "สมชาย ใจดี" });
  assert.equal(s.to, null);
  assert.deepEqual(s.extras, []);
});

test("แผนกใช้เป็นปลายทางได้ถ้าไม่มีทั้งคนและสถานที่ และต้องไม่ซ้ำใน extras", () => {
  const s = journeySides({ ...base, toDepartment: { name: "แผนกบัญชี" } });
  assert.deepEqual(s.to, { kind: "place", label: "แผนกบัญชี" });
  assert.deepEqual(s.extras, []);
});

test("ค่าที่เป็นช่องว่างล้วนไม่นับว่ามีข้อมูล", () => {
  const s = journeySides({ ...base, fromLocation: "   ", toLocation: "  " });
  assert.equal(s.from, null);
  assert.equal(s.to, null);
});

// ── อักษรย่อในวงกลม ─────────────────────────────────────────────────────────

test("อักษรย่อ: เอาตัวแรกของชื่อและนามสกุล", () => {
  assert.equal(initials("สมชาย ใจดี"), "สใ");
  assert.equal(initials("Somchai Jaidee"), "SJ");
});

test("อักษรย่อ: ชื่อเดียวเอาตัวแรกตัวเดียว · ว่างเปล่าไม่พัง", () => {
  assert.equal(initials("สมชาย"), "ส");
  assert.equal(initials("   "), "?");
});

// ── ระยะเวลาระหว่างสองรายการที่ติดกัน ──────────────────────────────────────

const row = (id: number, date: string, voided = false) =>
  ({ id, movementDate: new Date(date), voidedAt: voided ? new Date() : null });

test("ถือครองกี่วัน = ผลต่างกับรายการที่เก่ากว่าถัดไป (คิดจากที่ยังไม่ถูกยกเลิกเท่านั้น)", () => {
  // เรียงใหม่→เก่า เหมือนที่หน้าอุปกรณ์แสดง
  const spans = holdSpans([row(3, "2026-07-15"), row(2, "2026-07-02"), row(1, "2026-07-01")]);
  assert.equal(spans.get(3), 13);
  assert.equal(spans.get(2), 1);
  assert.equal(spans.get(1), null, "รายการแรกสุดไม่มีอะไรให้เทียบ");
});

test("รายการที่ถูกยกเลิกไม่ถูกนับเป็นจุดอ้างอิง — ไม่งั้นตัวเลขจะเพี้ยนจากแถวที่ไม่มีผลแล้ว", () => {
  const spans = holdSpans([row(3, "2026-07-15"), row(2, "2026-07-14", true), row(1, "2026-07-01")]);
  assert.equal(spans.get(3), 14, "ต้องเทียบกับ 1 ก.ค. ไม่ใช่ 14 ก.ค. ที่ถูกยกเลิก");
  assert.equal(spans.get(2), undefined, "แถวที่ยกเลิกไม่มีตัวเลขของตัวเอง");
});

test("วันเดียวกัน = 0 วัน (ไม่ใช่ null) — 0 กับ 'ไม่รู้' คนละความหมาย", () => {
  const spans = holdSpans([row(2, "2026-07-02"), row(1, "2026-07-02")]);
  assert.equal(spans.get(2), 0);
});

test("ประวัติว่างหรือมีแถวเดียวต้องไม่พัง", () => {
  assert.equal(holdSpans([]).size, 0);
  assert.equal(holdSpans([row(1, "2026-07-01")]).get(1), null);
});

// ── วันที่เกิดเหตุ vs วันที่คีย์เข้าระบบ ────────────────────────────────────
// movementDate เป็น @db.Date (ไม่มีเวลา) · เวลาที่เห็นบนจอมาจาก createdAt = ตอนคีї
// สองค่านี้ไม่ตรงกันเมื่อคีย์ย้อนหลัง ถ้าไม่กำกับ ผู้ใช้จะเข้าใจว่าเหตุเกิดตอนนั้นจริง

test("คีย์วันเดียวกับที่เกิดเหตุ = ไม่ต้องกำกับอะไร", () => {
  assert.equal(backdatedNote(new Date("2026-07-15"), new Date("2026-07-15T11:05:00")), null);
});

test("คีย์ย้อนหลังต้องบอกว่าบันทึกเมื่อไหร่ ไม่ปล่อยให้เข้าใจผิด", () => {
  const note = backdatedNote(new Date("2026-07-02"), new Date("2026-07-15T11:05:00"));
  assert.ok(note && note.includes("บันทึก"), "ต้องมีคำว่าบันทึก");
});

test("ไม่มี createdAt ก็ไม่ต้องกำกับ", () => {
  assert.equal(backdatedNote(new Date("2026-07-02"), null), null);
});

// ── สายการถือครอง (แถบตามสัดส่วนเวลา) ─────────────────────────────────────────

const D = (iso: string) => new Date(`${iso}T05:00:00Z`);
const NOW = D("2026-10-07").getTime();

test("สายการถือครอง: ผู้ใช้ → ร้านซ่อม → คลัง → ผู้ถือปัจจุบัน ตามจำนวนวันจริง", () => {
  const seg = custodySegments([
    { movementType: "assign", movementDate: D("2026-10-03"), who: "นนท์" },
    { movementType: "repair_in", movementDate: D("2026-09-30") },
    { movementType: "repair_out", movementDate: D("2026-08-26") },
    { movementType: "return", movementDate: D("2026-08-25") },
    { movementType: "assign", movementDate: D("2025-01-12"), who: "สมหญิง" },
  ], NOW);
  assert.deepEqual(seg.map((x) => [x.kind, x.label, x.days, x.current]), [
    ["user", "สมหญิง", 590, false], ["stock", "คลัง", 1, false], ["shop", "ร้านซ่อม", 35, false], ["stock", "คลัง", 3, false], ["user", "นนท์", 4, true],
  ]);
});

test("สายการถือครอง: โอนให้คนเดิมซ้ำรวมเป็นช่วงเดียว · ปลดระวางจบสาย ไม่มีผู้ถือปัจจุบัน", () => {
  const seg = custodySegments([
    { movementType: "assign", movementDate: D("2026-01-01"), who: "ก" },
    { movementType: "transfer", movementDate: D("2026-01-11"), who: "ก" },
    { movementType: "retire", movementDate: D("2026-01-21") },
  ], NOW);
  assert.deepEqual(seg.map((x) => [x.label, x.days, x.current]), [["ก", 20, false]]);
});

test("สายการถือครอง: ไม่มีรายการ หรือสั้นกว่า 1 วัน = ไม่มีแถบ", () => {
  assert.deepEqual(custodySegments([], NOW), []);
  assert.deepEqual(custodySegments([{ movementType: "assign", movementDate: new Date(NOW - 3_600_000), who: "ก" }], NOW), []);
});

test("ระยะเวลาเป็นคำ", () => {
  assert.equal(custodySpanLabel(12), "12 วัน");
  assert.equal(custodySpanLabel(590), "1 ปี 7 เดือน");
  assert.equal(custodySpanLabel(365), "11 เดือน");
});
