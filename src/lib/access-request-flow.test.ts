import test from "node:test";
import assert from "node:assert/strict";
import {
  canDecideStep,
  accessStepStamp,
  computeRequestStatus,
  activeStepNo,
  buildAccessSteps,
  isRequestLocked,
  canProvision,
  provisionProgress,
  snapshotTemplateStep,
  accessRequestKindLabel,
} from "./access-request-flow";

const NOW = new Date(2026, 7, 22, 10, 30);

function step(overrides: Partial<Parameters<typeof canDecideStep>[0]["step"]> = {}) {
  return {
    stepNo: 1,
    decision: "pending" as const,
    approverKind: "capability" as const,
    capability: "access:approve:it",
    mode: "approve_reject" as const,
    allowMagicLink: false,
    approverEmployeeId: null,
    approverAppUserId: null,
    ...overrides,
  };
}

function actor(overrides: Partial<Parameters<typeof canDecideStep>[0]["actor"]> = {}) {
  return {
    email: "it@x.com",
    employeeId: null,
    appUserId: null,
    caps: new Set<string>(["access:approve:it"]),
    via: "app" as const,
    tokenStepNo: null,
    ...overrides,
  };
}

// ── เดินสายอนุมัติทีละขั้น ───────────────────────────────────────────────────

test("ขั้นก่อนหน้ายังไม่อนุมัติครบ — ตัดสินใจขั้นถัดไปไม่ได้", () => {
  const r = canDecideStep({
    step: step({ stepNo: 2 }),
    priorSteps: [step({ stepNo: 1, decision: "pending" })],
    requestStatus: "pending",
    approve: true,
    actor: actor(),
  });
  assert.equal(r.ok, false);
});

test("ขั้นก่อนหน้าอนุมัติครบแล้ว — ตัดสินใจขั้นถัดไปได้", () => {
  const r = canDecideStep({
    step: step({ stepNo: 2 }),
    priorSteps: [step({ stepNo: 1, decision: "approved" })],
    requestStatus: "pending",
    approve: true,
    actor: actor(),
  });
  assert.equal(r.ok, true);
});

test("ตัดสินใจซ้ำไม่ได้ — ขั้นที่ approved แล้วกดอีกครั้งต้องถูกปฏิเสธ", () => {
  const r = canDecideStep({
    step: step({ decision: "approved" }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor(),
  });
  assert.equal(r.ok, false);
});

test("ใบที่ไม่ได้อยู่สถานะ pending ตัดสินใจขั้นไหนก็ไม่ได้", () => {
  const r = canDecideStep({
    step: step(),
    priorSteps: [],
    requestStatus: "approved",
    approve: true,
    actor: actor(),
  });
  assert.equal(r.ok, false);
});

// ── sign_only ปฏิเสธไม่ได้ (FM-IT-10 ไม่มีช่องไม่อนุมัติ) ──────────────────────

test("sign_only ปฏิเสธ (approve:false) ไม่ได้", () => {
  const r = canDecideStep({
    step: step({ mode: "sign_only" }),
    priorSteps: [],
    requestStatus: "pending",
    approve: false,
    actor: actor(),
  });
  assert.equal(r.ok, false);
});

test("sign_only อนุมัติ (approve:true) ได้ปกติ", () => {
  const r = canDecideStep({
    step: step({ mode: "sign_only" }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor(),
  });
  assert.equal(r.ok, true);
});

// ── โทเคนลิงก์ผูกกับขั้นเดียว ────────────────────────────────────────────────

test("โทเคนของขั้น 1 ใช้อนุมัติขั้น 2 ไม่ได้", () => {
  const r = canDecideStep({
    step: step({ stepNo: 2, approverKind: "department_head", capability: null, allowMagicLink: true, approverEmployeeId: 5 }),
    priorSteps: [step({ stepNo: 1, decision: "approved" })],
    requestStatus: "pending",
    approve: true,
    actor: actor({ via: "link", tokenStepNo: 1, caps: new Set() }),
  });
  assert.equal(r.ok, false);
});

test("โทเคนของขั้นนั้นเองอนุมัติได้โดยไม่ต้องยืนยันตัวตนเพิ่ม (ตกลงกับผู้ใช้แล้ว)", () => {
  const r = canDecideStep({
    step: step({ stepNo: 2, approverKind: "department_head", capability: null, allowMagicLink: true, approverEmployeeId: 5 }),
    priorSteps: [step({ stepNo: 1, decision: "approved" })],
    requestStatus: "pending",
    approve: true,
    actor: actor({ via: "link", tokenStepNo: 2, employeeId: null, caps: new Set() }),
  });
  assert.equal(r.ok, true);
});

test("ขั้นที่ไม่อนุญาตลิงก์ (allowMagicLink:false) อนุมัติผ่านลิงก์ไม่ได้แม้โทเคนตรง step", () => {
  const r = canDecideStep({
    step: step({ stepNo: 1, allowMagicLink: false }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor({ via: "link", tokenStepNo: 1, caps: new Set() }),
  });
  assert.equal(r.ok, false);
});

// ── ตัวตนตามชนิดผู้อนุมัติ (ทาง app เท่านั้น) ──────────────────────────────────

test("capability step: actor ไม่มี cap ที่ระบุ ตัดสินใจไม่ได้", () => {
  const r = canDecideStep({
    step: step({ capability: "access:approve:hr" }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor({ caps: new Set(["access:approve:it"]) }),
  });
  assert.equal(r.ok, false);
});

test("capability step: actor มี cap ที่ระบุ ตัดสินใจได้", () => {
  const r = canDecideStep({
    step: step({ capability: "access:approve:hr" }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor({ caps: new Set(["access:approve:hr"]) }),
  });
  assert.equal(r.ok, true);
});

test("department_head step: employeeId ตรงกับหัวหน้าที่ resolve ไว้ ตัดสินใจได้", () => {
  const r = canDecideStep({
    step: step({ approverKind: "department_head", capability: null, approverEmployeeId: 42 }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor({ employeeId: 42, caps: new Set() }),
  });
  assert.equal(r.ok, true);
});

test("แอดมินที่ไม่ใช่ผู้อนุมัติที่กำหนดไว้ ตัดสินใจแทนไม่ได้ — จุดสำคัญที่สุด: ไม่มีทางลัดสำหรับแอดมิน", () => {
  // แอดมินไม่มี cap "access:approve:hr" ในชุดที่ส่งมา (สมมติยังไม่ได้รับมอบสิทธิ์นี้) และไม่ใช่ employeeId/appUserId เป้าหมาย
  const rCap = canDecideStep({
    step: step({ capability: "access:approve:hr" }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor({ email: "admin@x.com", caps: new Set(["asset:write", "users:manage"]) }),
  });
  assert.equal(rCap.ok, false);

  const rAppUser = canDecideStep({
    step: step({ approverKind: "app_user", capability: null, approverAppUserId: 99 }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor({ email: "admin@x.com", appUserId: 1, caps: new Set() }),
  });
  assert.equal(rAppUser.ok, false);

  const rEmployee = canDecideStep({
    step: step({ approverKind: "department_head", capability: null, approverEmployeeId: 42 }),
    priorSteps: [],
    requestStatus: "pending",
    approve: true,
    actor: actor({ email: "admin@x.com", employeeId: 7, caps: new Set() }),
  });
  assert.equal(rEmployee.ok, false);
});

// ── ประทับผลตัดสินใจ ────────────────────────────────────────────────────────

test("accessStepStamp ประทับครบทุกฟิลด์เมื่อขั้นยัง pending", () => {
  const r = accessStepStamp(
    "approved",
    { decision: "pending" },
    { via: "app", email: "hr@x.com", employeeId: null, name: "คุณเอชอาร์", title: "ฝ่ายบุคคล", ip: "1.2.3.4", userAgent: "UA" },
    NOW,
  );
  assert.deepEqual(r, {
    decision: "approved",
    decidedAt: NOW,
    decidedByEmail: "hr@x.com",
    decidedByEmployeeId: null,
    decidedByName: "คุณเอชอาร์",
    decidedByTitle: "ฝ่ายบุคคล",
    decidedVia: "app",
    decidedIp: "1.2.3.4",
    decidedUserAgent: "UA",
  });
});

test("accessStepStamp ไม่เขียนทับขั้นที่ตัดสินใจไปแล้ว", () => {
  const r = accessStepStamp(
    "approved",
    { decision: "approved" },
    { via: "app", email: "x@x.com", employeeId: null, name: null, title: null, ip: null, userAgent: null },
    NOW,
  );
  assert.deepEqual(r, {});
});

// ── สถานะรวมของใบ ───────────────────────────────────────────────────────────

test("computeRequestStatus: มีขั้นใดขั้นหนึ่ง rejected → rejected แม้ขั้นหลังยัง pending", () => {
  const s = computeRequestStatus(
    [{ decision: "approved" }, { decision: "rejected" }, { decision: "pending" }],
    "pending",
  );
  assert.equal(s, "rejected");
});

test("computeRequestStatus: ครบทุกขั้น approved → approved", () => {
  const s = computeRequestStatus([{ decision: "approved" }, { decision: "approved" }], "pending");
  assert.equal(s, "approved");
});

test("computeRequestStatus: ยังตัดสินใจไม่ครบ → คงเป็น pending", () => {
  const s = computeRequestStatus([{ decision: "approved" }, { decision: "pending" }], "pending");
  assert.equal(s, "pending");
});

test("computeRequestStatus: สถานะที่ไม่ใช่ pending ไม่ถูกคำนวณทับ (cancelled ต้องคงเดิม)", () => {
  const s = computeRequestStatus([{ decision: "approved" }, { decision: "approved" }], "cancelled");
  assert.equal(s, "cancelled");
});

// ── ตัวติดตามขั้น ───────────────────────────────────────────────────────────

test("activeStepNo: คืน stepNo แรกที่ยัง pending", () => {
  assert.equal(
    activeStepNo([{ stepNo: 1, decision: "approved" }, { stepNo: 2, decision: "pending" }, { stepNo: 3, decision: "pending" }]),
    2,
  );
});

test("activeStepNo: null เมื่อครบทุกขั้นแล้ว", () => {
  assert.equal(activeStepNo([{ stepNo: 1, decision: "approved" }, { stepNo: 2, decision: "approved" }]), null);
});

test("buildAccessSteps: ผ่านแล้ว=done · ปัจจุบัน=active · ที่เหลือ=todo", () => {
  const steps = buildAccessSteps([
    { stepNo: 1, label: "a", decision: "approved" },
    { stepNo: 2, label: "b", decision: "pending" },
    { stepNo: 3, label: "c", decision: "pending" },
  ]);
  assert.deepEqual(steps.map((s) => s.state), ["done", "active", "todo"]);
});

test("buildAccessSteps: ขั้นที่ถูกตีกลับ = rejected และขั้นหลังจากนั้นค้างเป็น todo ตลอดไป (ไม่ active)", () => {
  const steps = buildAccessSteps([
    { stepNo: 1, label: "a", decision: "approved" },
    { stepNo: 2, label: "b", decision: "rejected" },
    { stepNo: 3, label: "c", decision: "pending" },
  ]);
  assert.deepEqual(steps.map((s) => s.state), ["done", "rejected", "todo"]);
});

// ── ล็อกเนื้อใบ / provisioning ──────────────────────────────────────────────

test("isRequestLocked: draft/pending แก้ได้ ที่เหลือแก้ไม่ได้", () => {
  assert.equal(isRequestLocked("draft"), false);
  assert.equal(isRequestLocked("pending"), false);
  assert.equal(isRequestLocked("approved"), true);
  assert.equal(isRequestLocked("rejected"), true);
  assert.equal(isRequestLocked("cancelled"), true);
  assert.equal(isRequestLocked("provisioning"), true);
  assert.equal(isRequestLocked("completed"), true);
});

test("canProvision: ทำเช็คลิสต์ได้เฉพาะ approved/provisioning", () => {
  assert.equal(canProvision("approved"), true);
  assert.equal(canProvision("provisioning"), true);
  assert.equal(canProvision("pending"), false);
  assert.equal(canProvision("completed"), false);
});

test("provisionProgress: นับงานที่ทำแล้ว/ทั้งหมด และ complete เมื่อครบ", () => {
  assert.deepEqual(provisionProgress([{ doneAt: NOW }, { doneAt: null }, { doneAt: NOW }]), { done: 2, total: 3, complete: false });
  assert.deepEqual(provisionProgress([{ doneAt: NOW }, { doneAt: NOW }]), { done: 2, total: 2, complete: true });
  assert.deepEqual(provisionProgress([]), { done: 0, total: 0, complete: false });
});

// ── ป้ายชื่อ 3 kind ─────────────────────────────────────────────────────────

test("accessRequestKindLabel: ครบทั้ง 3 kind ไม่ตกหล่น", () => {
  assert.equal(accessRequestKindLabel("grant"), "ขอสิทธิ์ใช้งานระบบ");
  assert.equal(accessRequestKindLabel("modify"), "แก้ไขสิทธิ์ใช้งานระบบ");
  assert.equal(accessRequestKindLabel("revoke"), "ยกเลิกสิทธิ์ใช้งานระบบ");
});

// ── snapshot จาก template ───────────────────────────────────────────────────

test("snapshotTemplateStep: คัดลอกฟิลด์ครบ decision เริ่มที่ pending เสมอ", () => {
  const s = snapshotTemplateStep({
    stepNo: 4,
    label: "กรรมการผู้จัดการ ผู้อนุมัติ",
    approverKind: "app_user",
    capability: null,
    appUserId: 9,
    employeeId: null,
    printedName: "นายพันธุ์สิทธิ์ ชลิบทอง",
    printedTitle: "กรรมการผู้จัดการ ผู้อนุมัติ",
    mode: "approve_reject",
    allowMagicLink: true,
  });
  assert.equal(s.decision, "pending");
  assert.equal(s.appUserId, 9);
  assert.equal(s.printedName, "นายพันธุ์สิทธิ์ ชลิบทอง");
});
