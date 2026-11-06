import { test } from "node:test";
import assert from "node:assert/strict";
import { onboardingProgress, startDateText, type OnboardingInput } from "./progress.pure";

const base: OnboardingInput = {
  startDate: "2026-11-16", today: "2026-11-06", reservedCount: 2, reservedLabels: ["NB-12-02", "Samsung"], handedOverAt: null,
  employeeEmail: null, m365Plan: null,
  accessRequest: { requestNo: "FM-IT-01-0-0012", status: "pending", wantsM365: true, currentStepLabel: "ขั้นที่ 1", tasksTotal: 0, tasksDone: 0, taskLabels: [] },
};

test("onboardingProgress: เริ่มต้น = ทะเบียน + จองแล้ว (2/6) ยังไม่ถึงเวลาเตือน", () => {
  const p = onboardingProgress(base);
  assert.equal(p.done, 2);
  assert.equal(p.total, 6);
  assert.equal(p.daysToStart, 10);
  assert.equal(p.warn, false);
  assert.equal(p.steps.find((s) => s.key === "access")?.sub, "FM-IT-01-0-0012 · รออนุมัติขั้นที่ 1");
});

test("onboardingProgress: เหลือ 3 วันแต่ยังไม่ครบ → เตือน · เริ่มงานไปแล้วยังเตือน", () => {
  assert.equal(onboardingProgress({ ...base, today: "2026-11-13" }).warn, true);
  assert.equal(onboardingProgress({ ...base, today: "2026-11-20" }).warn, true);
});

test("onboardingProgress: ครบทุกขั้น → complete และไม่เตือนแม้ถึงวัน", () => {
  const p = onboardingProgress({
    ...base, today: "2026-11-16", handedOverAt: "2026-11-16T02:00:00Z", reservedCount: 0, employeeEmail: "a@semed.co.th",
    accessRequest: { ...base.accessRequest!, status: "provisioning", tasksTotal: 4, tasksDone: 4 },
  });
  assert.equal(p.complete, true);
  assert.equal(p.warn, false);
});

test("onboardingProgress: ไม่ใช้ M365 / ใบไม่ได้ขอ M365 → ขั้นอีเมลผ่าน · ไม่จองเครื่อง → ขั้นส่งมอบผ่าน", () => {
  const p1 = onboardingProgress({ ...base, m365Plan: "none" });
  assert.equal(p1.steps.find((s) => s.key === "email")?.done, true);
  const p2 = onboardingProgress({ ...base, accessRequest: { ...base.accessRequest!, wantsM365: false } });
  assert.equal(p2.steps.find((s) => s.key === "email")?.done, true);
  const p3 = onboardingProgress({ ...base, reservedCount: 0, reservedLabels: [] });
  assert.equal(p3.steps.find((s) => s.key === "handover")?.done, true);
});

test("onboardingProgress: ไม่มีใบขอสิทธิ์ → ขั้นสิทธิ์และงานเตรียมบัญชียังไม่ผ่าน · ใบ completed ไม่มีเช็กลิสต์ก็ผ่าน", () => {
  const p = onboardingProgress({ ...base, accessRequest: null });
  assert.equal(p.steps.find((s) => s.key === "access")?.done, false);
  assert.equal(p.steps.find((s) => s.key === "tasks")?.done, false);
  const q = onboardingProgress({ ...base, accessRequest: { ...base.accessRequest!, status: "completed" } });
  assert.equal(q.steps.find((s) => s.key === "tasks")?.done, true);
});

test("startDateText", () => {
  assert.equal(startDateText(10), "อีก 10 วัน");
  assert.equal(startDateText(0), "เริ่มงานวันนี้");
  assert.equal(startDateText(-2), "เริ่มงานมาแล้ว 2 วัน");
});
