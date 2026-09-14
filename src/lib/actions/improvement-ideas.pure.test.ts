import { test } from "node:test";
import assert from "node:assert/strict";
import { assessIdeaStatusTransition, assessPublishChange, assessPromoteEligibility, isTerminalIdeaStatus } from "./improvement-ideas.pure";

test("assessIdeaStatusTransition: new -> reviewing ผ่าน", () => {
  assert.equal(assessIdeaStatusTransition("new", "reviewing"), null);
});

test("assessIdeaStatusTransition: new -> parked ผ่าน (ข้าม reviewing ได้)", () => {
  assert.equal(assessIdeaStatusTransition("new", "parked"), null);
});

test("assessIdeaStatusTransition: new -> rejected ผ่าน (ปฏิเสธตั้งแต่แรกได้)", () => {
  assert.equal(assessIdeaStatusTransition("new", "rejected"), null);
});

test("assessIdeaStatusTransition: reviewing -> parked ผ่าน", () => {
  assert.equal(assessIdeaStatusTransition("reviewing", "parked"), null);
});

test("assessIdeaStatusTransition: parked -> reviewing ผ่าน (ไม่ใช่สถานะจบ กลับมาได้)", () => {
  assert.equal(assessIdeaStatusTransition("parked", "reviewing"), null);
});

test("assessIdeaStatusTransition: parked -> parked (สถานะเดิม) ไม่ผ่าน", () => {
  assert.match(assessIdeaStatusTransition("parked", "parked") ?? "", /อยู่แล้ว/);
});

test('assessIdeaStatusTransition: ห้ามตั้ง "promoted" ตรงๆ ต้องผ่านปุ่มยกเป็นโครงการเท่านั้น', () => {
  assert.match(assessIdeaStatusTransition("reviewing", "promoted") ?? "", /ยกเป็นโครงการ/);
});

test("assessIdeaStatusTransition: rejected เป็นสถานะจบ เปลี่ยนต่อไม่ได้", () => {
  assert.match(assessIdeaStatusTransition("rejected", "reviewing") ?? "", /ปิดเรื่องแล้ว/);
});

test("assessIdeaStatusTransition: promoted เป็นสถานะจบ เปลี่ยนต่อไม่ได้", () => {
  assert.match(assessIdeaStatusTransition("promoted", "parked") ?? "", /ปิดเรื่องแล้ว/);
});

test("assessIdeaStatusTransition: new -> promoted ตรงๆ ไม่ผ่าน แม้จะเป็นสถานะต้นทาง", () => {
  assert.match(assessIdeaStatusTransition("new", "promoted") ?? "", /ยกเป็นโครงการ/);
});

test("assessPublishChange: เผยแพร่ไอเดียที่ rejected ไม่ผ่าน", () => {
  assert.match(assessPublishChange("rejected", true) ?? "", /ห้ามเผยแพร่/);
});

test("assessPublishChange: ปิดการเผยแพร่ของ rejected ทำได้ (เผื่อกรณีเผยแพร่ไว้ก่อนแล้วค่อยปฏิเสธ)", () => {
  assert.equal(assessPublishChange("rejected", false), null);
});

test("assessPublishChange: เผยแพร่สถานะอื่นทำได้ปกติ", () => {
  assert.equal(assessPublishChange("new", true), null);
  assert.equal(assessPublishChange("reviewing", true), null);
  assert.equal(assessPublishChange("parked", true), null);
  assert.equal(assessPublishChange("promoted", true), null);
});

test("assessPromoteEligibility: new/reviewing/parked ยกเป็นโครงการได้ทั้งหมด (ไม่บังคับผ่าน reviewing ก่อน)", () => {
  assert.equal(assessPromoteEligibility("new"), null);
  assert.equal(assessPromoteEligibility("reviewing"), null);
  assert.equal(assessPromoteEligibility("parked"), null);
});

test("assessPromoteEligibility: rejected/promoted ยกเป็นโครงการไม่ได้ (ปิดเรื่องแล้ว)", () => {
  assert.match(assessPromoteEligibility("rejected") ?? "", /ปิดเรื่องแล้ว/);
  assert.match(assessPromoteEligibility("promoted") ?? "", /ปิดเรื่องแล้ว/);
});

test("isTerminalIdeaStatus: rejected/promoted จบแล้ว, ที่เหลือยังไม่จบ", () => {
  assert.equal(isTerminalIdeaStatus("rejected"), true);
  assert.equal(isTerminalIdeaStatus("promoted"), true);
  assert.equal(isTerminalIdeaStatus("new"), false);
  assert.equal(isTerminalIdeaStatus("reviewing"), false);
  assert.equal(isTerminalIdeaStatus("parked"), false);
});
