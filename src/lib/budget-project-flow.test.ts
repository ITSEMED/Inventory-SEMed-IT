import test from "node:test";
import assert from "node:assert/strict";
import { projectStamp, isProjectLocked, buildProjectDocSteps, canMarkActual, canTransitionTo } from "./budget-project-flow";

const NOW = new Date(2026, 7, 20, 10, 30);

// ── ประทับเวลาผู้จัดทำ/ตรวจสอบ/อนุมัติ ──────────────────────────────────────

test("เปลี่ยนสถานะแล้วประทับเวลา + อีเมลของขั้นนั้น", () => {
  assert.deepEqual(projectStamp("submitted", {}, NOW, "a@x.com"), { preparedAt: NOW, preparedByEmail: "a@x.com" });
  assert.deepEqual(projectStamp("reviewing", {}, NOW, "b@x.com"), { reviewedAt: NOW, reviewedByEmail: "b@x.com" });
  assert.deepEqual(projectStamp("approved", {}, NOW, "c@x.com"), { approvedAt: NOW, approvedByEmail: "c@x.com" });
});

test("กลับไปสถานะร่างไม่ประทับอะไร", () => {
  assert.deepEqual(projectStamp("draft", {}, NOW, "a@x.com"), {});
});

test("ตีกลับแล้วเดินหน้าใหม่ ต้องไม่ลบประวัติเดิม — เหตุการณ์เกิดไปแล้ว", () => {
  const earlier = new Date(2026, 0, 5);
  assert.deepEqual(projectStamp("submitted", { preparedAt: earlier }, NOW, "someone-else@x.com"), {},
    "preparedAt เดิมต้องไม่ถูกเขียนทับด้วยคนใหม่/เวลาใหม่");
  assert.deepEqual(projectStamp("approved", { approvedAt: earlier }, NOW, "x@x.com"), {});
});

// ── การล็อกเอกสาร ───────────────────────────────────────────────────────────

test("อนุมัติแล้วเท่านั้นที่ล็อก", () => {
  assert.equal(isProjectLocked("approved"), true);
  assert.equal(isProjectLocked("draft"), false);
  assert.equal(isProjectLocked("submitted"), false);
  assert.equal(isProjectLocked("reviewing"), false);
});

// ── การเดินขั้นเอกสาร ───────────────────────────────────────────────────────

test("เดินหน้าได้ทีละขั้นเท่านั้น", () => {
  assert.equal(canTransitionTo("draft", "submitted"), true);
  assert.equal(canTransitionTo("submitted", "reviewing"), true);
  assert.equal(canTransitionTo("reviewing", "approved"), true);
});

test("ข้ามขั้นไม่ได้ — กันประทับชื่อผู้ตรวจถาวรบนเอกสารที่ไม่เคยผ่านการจัดทำ", () => {
  assert.equal(canTransitionTo("draft", "reviewing"), false);
  assert.equal(canTransitionTo("draft", "approved"), false);
  assert.equal(canTransitionTo("submitted", "approved"), false);
});

test("ถอยกลับ (ตีกลับ) ได้อิสระทุกขั้น", () => {
  assert.equal(canTransitionTo("approved", "draft"), true);
  assert.equal(canTransitionTo("approved", "reviewing"), true);
  assert.equal(canTransitionTo("reviewing", "draft"), true);
  assert.equal(canTransitionTo("submitted", "draft"), true);
});

test("อยู่สถานะเดิมถือว่าผ่าน (กดซ้ำไม่ควรเด้ง error)", () => {
  assert.equal(canTransitionTo("reviewing", "reviewing"), true);
});

// ── ตัวติดตามขั้น ───────────────────────────────────────────────────────────

test("stepper: ผ่านแล้ว=done · ปัจจุบัน=active · ที่เหลือ=todo", () => {
  const steps = buildProjectDocSteps("reviewing");
  assert.deepEqual(steps.map((s) => s.state), ["done", "done", "active", "todo"]);
  assert.deepEqual(steps.map((s) => s.key), ["draft", "submitted", "reviewing", "approved"]);
});

test("stepper: อนุมัติแล้ว ทุกขั้นก่อนหน้าเป็น done และขั้นสุดท้าย active", () => {
  assert.deepEqual(buildProjectDocSteps("approved").map((s) => s.state), ["done", "done", "done", "active"]);
});

// ── สิทธิ์กรอกผลจริง ────────────────────────────────────────────────────────

const base = {
  docStatus: "draft" as const,
  operatorEmail: "pic@x.com",
  activityPicEmail: null,
  projectPicEmail: null,
  hasWriteCap: false,
  hasApproveCap: false,
};

test("คนมีสิทธิ์ budget:write กรอกได้เสมอ", () => {
  assert.equal(canMarkActual({ ...base, hasWriteCap: true }), true);
});

test("P.I.C ของกิจกรรมกรอกผลงานตัวเองได้ แม้ไม่มี budget:write", () => {
  assert.equal(canMarkActual({ ...base, activityPicEmail: "pic@x.com" }), true);
});

test("P.I.C ระดับโครงการก็กรอกได้ (คุมทั้งโครงการ)", () => {
  assert.equal(canMarkActual({ ...base, projectPicEmail: "pic@x.com" }), true);
});

test("เทียบอีเมลไม่สนตัวพิมพ์เล็กใหญ่", () => {
  assert.equal(canMarkActual({ ...base, operatorEmail: "PIC@X.com", activityPicEmail: "pic@x.com" }), true);
});

test("คนนอกที่ไม่ใช่ P.I.C และไม่มีสิทธิ์ กรอกไม่ได้", () => {
  assert.equal(canMarkActual({ ...base, operatorEmail: "other@x.com", activityPicEmail: "pic@x.com" }), false);
});

test("ไม่ได้ล็อกอิน กรอกไม่ได้ (ไม่ใช่ผ่านเพราะ null === null)", () => {
  assert.equal(canMarkActual({ ...base, operatorEmail: null, activityPicEmail: null, projectPicEmail: null }), false);
});

test("แผนที่อนุมัติแล้ว: P.I.C กรอกไม่ได้แล้ว ต้องมีสิทธิ์อนุมัติเท่านั้น", () => {
  assert.equal(canMarkActual({ ...base, docStatus: "approved", activityPicEmail: "pic@x.com" }), false);
  assert.equal(canMarkActual({ ...base, docStatus: "approved", hasWriteCap: true }), false, "budget:write อย่างเดียวไม่พอเมื่อล็อกแล้ว");
  assert.equal(canMarkActual({ ...base, docStatus: "approved", hasApproveCap: true }), true);
});
