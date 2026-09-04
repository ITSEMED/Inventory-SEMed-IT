import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assessGenericStatusChange,
  assessStartPause,
  findOverlappingPause,
  intervalsOverlap,
  isTerminalDesignStatus,
  validatePauseWindow,
} from "./design-requests.pure";

const d = (s: string) => new Date(s);

test("intervalsOverlap: สองช่วงปิดที่ไม่แตะกันเลย ไม่คาบเกี่ยว", () => {
  assert.equal(
    intervalsOverlap({ startedAt: d("2569-09-01T00:00:00Z"), endedAt: d("2569-09-02T00:00:00Z") }, { startedAt: d("2569-09-03T00:00:00Z"), endedAt: d("2569-09-04T00:00:00Z") }),
    false
  );
});

test("intervalsOverlap: สองช่วงปิดที่ซ้อนกันบางส่วน คาบเกี่ยว", () => {
  assert.equal(
    intervalsOverlap({ startedAt: d("2569-09-01T00:00:00Z"), endedAt: d("2569-09-03T00:00:00Z") }, { startedAt: d("2569-09-02T00:00:00Z"), endedAt: d("2569-09-04T00:00:00Z") }),
    true
  );
});

test("intervalsOverlap: ช่วงที่ยังเปิดอยู่ (endedAt=null) คาบเกี่ยวกับช่วงปิดที่เริ่มทีหลัง", () => {
  assert.equal(intervalsOverlap({ startedAt: d("2569-09-01T00:00:00Z"), endedAt: null }, { startedAt: d("2569-09-05T00:00:00Z"), endedAt: d("2569-09-06T00:00:00Z") }), true);
});

test("intervalsOverlap: ช่วงที่ยังเปิดอยู่ ไม่คาบเกี่ยวกับช่วงปิดที่จบก่อนเริ่ม", () => {
  assert.equal(intervalsOverlap({ startedAt: d("2569-09-05T00:00:00Z"), endedAt: null }, { startedAt: d("2569-09-01T00:00:00Z"), endedAt: d("2569-09-02T00:00:00Z") }), false);
});

test("findOverlappingPause: เจอ id ที่คาบเกี่ยว ข้ามตัวเองตอนแก้ไข", () => {
  const existing = [
    { id: 1, startedAt: d("2569-09-01T00:00:00Z"), endedAt: d("2569-09-02T00:00:00Z") },
    { id: 2, startedAt: d("2569-09-05T00:00:00Z"), endedAt: d("2569-09-06T00:00:00Z") },
  ];
  assert.equal(findOverlappingPause(existing, { startedAt: d("2569-09-01T12:00:00Z"), endedAt: d("2569-09-01T18:00:00Z") }), 1);
  assert.equal(findOverlappingPause(existing, { startedAt: d("2569-09-01T00:00:00Z"), endedAt: d("2569-09-02T00:00:00Z") }, 1), null);
  assert.equal(findOverlappingPause(existing, { startedAt: d("2569-09-03T00:00:00Z"), endedAt: d("2569-09-04T00:00:00Z") }), null);
});

test("validatePauseWindow: ช่วงปกติผ่าน", () => {
  assert.equal(
    validatePauseWindow({ startedAt: d("2569-09-02T00:00:00Z"), endedAt: d("2569-09-03T00:00:00Z"), requestCreatedAt: d("2569-09-01T00:00:00Z"), now: d("2569-09-05T00:00:00Z") }),
    null
  );
});

test("validatePauseWindow: startedAt ก่อนวันสร้างคำร้อง → error", () => {
  const err = validatePauseWindow({ startedAt: d("2569-08-30T00:00:00Z"), endedAt: null, requestCreatedAt: d("2569-09-01T00:00:00Z"), now: d("2569-09-05T00:00:00Z") });
  assert.match(err ?? "", /ก่อนวันที่สร้างคำร้อง/);
});

test("validatePauseWindow: startedAt อยู่ในอนาคต → error", () => {
  const err = validatePauseWindow({ startedAt: d("2569-09-10T00:00:00Z"), endedAt: null, requestCreatedAt: d("2569-09-01T00:00:00Z"), now: d("2569-09-05T00:00:00Z") });
  assert.match(err ?? "", /อนาคต/);
});

test("validatePauseWindow: endedAt อยู่ในอนาคต → error", () => {
  const err = validatePauseWindow({ startedAt: d("2569-09-02T00:00:00Z"), endedAt: d("2569-09-10T00:00:00Z"), requestCreatedAt: d("2569-09-01T00:00:00Z"), now: d("2569-09-05T00:00:00Z") });
  assert.match(err ?? "", /อนาคต/);
});

test("validatePauseWindow: endedAt ก่อนหรือเท่ากับ startedAt → error", () => {
  const err = validatePauseWindow({ startedAt: d("2569-09-02T00:00:00Z"), endedAt: d("2569-09-02T00:00:00Z"), requestCreatedAt: d("2569-09-01T00:00:00Z"), now: d("2569-09-05T00:00:00Z") });
  assert.match(err ?? "", /หลังเวลาเริ่ม/);
});

test("isTerminalDesignStatus: delivered/cancelled จบแล้ว อื่นๆ ยังไม่จบ", () => {
  assert.equal(isTerminalDesignStatus("delivered"), true);
  assert.equal(isTerminalDesignStatus("cancelled"), true);
  assert.equal(isTerminalDesignStatus("new"), false);
  assert.equal(isTerminalDesignStatus("accepted"), false);
  assert.equal(isTerminalDesignStatus("in_progress"), false);
  assert.equal(isTerminalDesignStatus("waiting_info"), false);
  assert.equal(isTerminalDesignStatus("review"), false);
});

test("assessGenericStatusChange: ห้ามตั้ง waiting_info/delivered ผ่านเส้นทางทั่วไป", () => {
  assert.match(assessGenericStatusChange("in_progress", "waiting_info") ?? "", /ปุ่มเฉพาะ/);
  assert.match(assessGenericStatusChange("in_progress", "delivered") ?? "", /ปุ่มเฉพาะ/);
});

test("assessGenericStatusChange: ยังไม่รับงาน (new) เปลี่ยนได้แค่ cancelled", () => {
  assert.match(assessGenericStatusChange("new", "in_progress") ?? "", /ต้องรับงาน/);
  assert.equal(assessGenericStatusChange("new", "cancelled"), null);
});

test("assessGenericStatusChange: งานที่จบแล้วเปลี่ยนสถานะเพิ่มไม่ได้", () => {
  assert.match(assessGenericStatusChange("delivered", "in_progress") ?? "", /จบแล้ว/);
  assert.match(assessGenericStatusChange("cancelled", "review") ?? "", /จบแล้ว/);
});

test("assessGenericStatusChange: ทางที่เปลี่ยนได้ปกติ ผ่าน", () => {
  assert.equal(assessGenericStatusChange("accepted", "in_progress"), null);
  assert.equal(assessGenericStatusChange("in_progress", "review"), null);
});

test("assessGenericStatusChange: ออกจาก waiting_info ผ่านเส้นทางทั่วไปไม่ได้ (ต้องกด \"ทำงานต่อ\" ปิด pause ก่อน)", () => {
  assert.match(assessGenericStatusChange("waiting_info", "in_progress") ?? "", /ทำงานต่อ/);
  assert.match(assessGenericStatusChange("waiting_info", "review") ?? "", /ทำงานต่อ/);
  assert.match(assessGenericStatusChange("waiting_info", "cancelled") ?? "", /ทำงานต่อ/);
});

test("assessStartPause: ยังไม่รับงาน (ไม่มี committedDueDate) → reject", () => {
  const err = assessStartPause({ hasCommittedDueDate: false, status: "new", hasOpenPause: false });
  assert.match(err ?? "", /ต้องรับงาน/);
});

test("assessStartPause: งานจบแล้ว → reject", () => {
  const err = assessStartPause({ hasCommittedDueDate: true, status: "delivered", hasOpenPause: false });
  assert.match(err ?? "", /จบแล้ว/);
});

test("assessStartPause: มีช่วงหยุดเปิดค้างอยู่แล้ว → reject ห้ามซ้อน", () => {
  const err = assessStartPause({ hasCommittedDueDate: true, status: "in_progress", hasOpenPause: true });
  assert.match(err ?? "", /ยังไม่ปิด/);
});

test("assessStartPause: รับงานแล้ว ยังไม่จบ ไม่มีช่วงหยุดค้าง → ผ่าน", () => {
  assert.equal(assessStartPause({ hasCommittedDueDate: true, status: "in_progress", hasOpenPause: false }), null);
});
