import { test } from "node:test";
import assert from "node:assert/strict";
import { activeStep, approvalChain, changeClashes, changeRisk, changeStatusView, fmtChangeMinutes, nextChangeNo, requestNoFromLabel } from "./changes";

test("changeRisk: ผลคูณ ≥6 สูง · 3–4 กลาง · ≤2 ต่ำ", () => {
  assert.equal(changeRisk(1, 1), 1);
  assert.equal(changeRisk(1, 2), 1);
  assert.equal(changeRisk(1, 3), 2);
  assert.equal(changeRisk(2, 2), 2);
  assert.equal(changeRisk(2, 3), 3);
  assert.equal(changeRisk(3, 3), 3);
});

test("approvalChain: มาตรฐานไม่มีขั้น · ฉุกเฉินอนุมัติย้อนหลังขั้นเดียว", () => {
  assert.deepEqual(approvalChain("standard", 3, true), []);
  assert.deepEqual(approvalChain("emergency", 3, true), [{ role: "it_head", retroactive: true }]);
});

test("approvalChain: ปกติ ต่ำ/กลาง/สูง และข้ามเจ้าของระบบเมื่อระบบไม่ได้ตั้งเจ้าของ", () => {
  assert.deepEqual(approvalChain("normal", 1, true).map((s) => s.role), ["it_head"]);
  assert.deepEqual(approvalChain("normal", 2, true).map((s) => s.role), ["it_head", "owner"]);
  assert.deepEqual(approvalChain("normal", 3, true).map((s) => s.role), ["it_head", "owner", "director"]);
  assert.deepEqual(approvalChain("normal", 2, false).map((s) => s.role), ["it_head"]);
  assert.deepEqual(approvalChain("normal", 3, false).map((s) => s.role), ["it_head", "director"]);
});

test("activeStep: ขั้นแรกที่ยังรอ · มีขั้นไม่อนุมัติ = ไม่มีขั้นรอ", () => {
  const s = (stepNo: number, decision: "pending" | "approved" | "rejected") => ({ stepNo, decision, retroactive: false });
  assert.equal(activeStep([s(2, "pending"), s(1, "approved")])?.stepNo, 2);
  assert.equal(activeStep([s(1, "approved"), s(2, "approved")]), null);
  assert.equal(activeStep([s(1, "rejected"), s(2, "pending")]), null);
});

test("changeStatusView: รออนุมัติบอกขั้น · ฉุกเฉินที่เสร็จแล้วแต่ยังไม่อนุมัติย้อนหลัง", () => {
  const pending = changeStatusView({
    status: "pending", changeType: "normal", result: null,
    steps: [{ stepNo: 1, decision: "approved", retroactive: false, label: "หัวหน้า IT" }, { stepNo: 2, decision: "pending", retroactive: false, label: "เจ้าของระบบ HIS" }],
  });
  assert.equal(pending.label, "รออนุมัติ ขั้น 2/2");
  assert.equal(pending.sub, "รอ เจ้าของระบบ HIS");
  const retro = changeStatusView({ status: "done", changeType: "emergency", result: "success", steps: [{ stepNo: 1, decision: "pending", retroactive: true, label: "หัวหน้า IT" }] });
  assert.equal(retro.key, "retro");
  const back = changeStatusView({ status: "done", changeType: "normal", result: "rolled_back", steps: [] });
  assert.equal(back.label, "ย้อนกลับแล้ว");
});

test("nextChangeNo: ต่อจากเลขสูงสุดของปีนั้น ไม่สนปีอื่น", () => {
  assert.equal(nextChangeNo([], 2569), "CHG-2569-0001");
  assert.equal(nextChangeNo(["CHG-2569-0003", "CHG-2569-0010", "CHG-2568-0099"], 2569), "CHG-2569-0011");
});

test("changeClashes: ระบบเดียวกัน วันเดียวกัน · ร่าง/ปิดแล้วไม่นับ", () => {
  const m = changeClashes([
    { id: 1, systemId: 1, status: "pending", dayKey: "2026-10-22" },
    { id: 2, systemId: 1, status: "approved", dayKey: "2026-10-22" },
    { id: 3, systemId: 1, status: "draft", dayKey: "2026-10-22" },
    { id: 4, systemId: 2, status: "approved", dayKey: "2026-10-22" },
    { id: 5, systemId: 1, status: "done", dayKey: "2026-10-22" },
  ]);
  assert.deepEqual(m.get(1), [2]);
  assert.deepEqual(m.get(2), [1]);
  assert.equal(m.has(3), false);
  assert.equal(m.has(4), false);
});

test("fmtChangeMinutes", () => {
  assert.equal(fmtChangeMinutes(0, "ไม่หยุด"), "ไม่หยุด");
  assert.equal(fmtChangeMinutes(45), "45 นาที");
  assert.equal(fmtChangeMinutes(120), "2 ชม.");
  assert.equal(fmtChangeMinutes(90), "1.5 ชม.");
});

test("requestNoFromLabel: ป้ายจากรายการหรือเลขที่ที่พิมพ์เอง → เลขที่", () => {
  assert.equal(requestNoFromLabel("RQ-20261017-0012 · IT Support · พิมพ์ใบสั่งยาไม่ออก"), "RQ-20261017-0012");
  assert.equal(requestNoFromLabel("  RQ-20261017-0012 "), "RQ-20261017-0012");
  assert.equal(requestNoFromLabel(""), "");
  assert.equal(requestNoFromLabel(null), "");
});

test("dropRepeatApprovers: คนเดียวกันได้ขั้นเดียว · ขั้นที่ยังไม่ตั้งคนไม่นับว่าซ้ำ", async () => {
  const { dropRepeatApprovers } = await import("./changes");
  const steps = [{ role: "it_head", approverEmployeeId: 1 }, { role: "owner", approverEmployeeId: 1 }, { role: "director", approverEmployeeId: 2 }];
  assert.deepEqual(dropRepeatApprovers(steps).map((s) => s.role), ["it_head", "director"]);
  const unset = [{ role: "it_head", approverEmployeeId: null }, { role: "director", approverEmployeeId: null }];
  assert.equal(dropRepeatApprovers(unset).length, 2);
});

test("canDecideChange: ผู้อนุมัติที่ตั้งไว้ · ขั้นว่าง = ผู้ดูแลระบบ · ผู้อนุมัติเป็นผู้ลงมือ = ผู้ดูแลระบบแทน · ผู้ลงมือห้ามเสมอ", async () => {
  const { canDecideChange } = await import("./changes");
  const v = (employeeId: number | null, isAdmin = false, isImplementer = false) => ({ employeeId, isAdmin, isImplementer });
  assert.equal(canDecideChange({ approverEmployeeId: 5, approverIsImplementer: false }, v(5)), true);
  assert.equal(canDecideChange({ approverEmployeeId: 5, approverIsImplementer: false }, v(9, true)), false);
  assert.equal(canDecideChange({ approverEmployeeId: null, approverIsImplementer: false }, v(9, true)), true);
  assert.equal(canDecideChange({ approverEmployeeId: 5, approverIsImplementer: true }, v(9, true)), true);
  assert.equal(canDecideChange({ approverEmployeeId: 5, approverIsImplementer: true }, v(5, true, true)), false);
  assert.equal(canDecideChange({ approverEmployeeId: 5, approverIsImplementer: true }, v(9)), false);
});
