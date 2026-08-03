import test from "node:test";
import assert from "node:assert/strict";
import { buildRepairSteps, repairTone, repairHeadline, sentStepLabel } from "./repair-timeline-steps";

const base = { type: "repair", status: "open", createdAt: "2026-08-01T09:00:00.000Z" };
const states = (i: Parameters<typeof buildRepairSteps>[0]) => buildRepairSteps(i).map((s) => s.state);

test("เปิดใบงานแต่ยังไม่ส่ง: อยู่ขั้นแรก", () => {
  assert.deepEqual(states(base), ["active", "todo", "todo", "todo"]);
});

test("มีวันส่งแล้วแต่สถานะยัง open: เดินไปขั้น 'ส่งซ่อม'", () => {
  assert.deepEqual(
    states({ ...base, sentDate: "2026-08-02T00:00:00.000Z" }),
    ["done", "active", "todo", "todo"]
  );
});

test("in_progress: อยู่ขั้นกำลังดำเนินการ", () => {
  assert.deepEqual(
    states({ ...base, status: "in_progress", sentDate: "2026-08-02T00:00:00.000Z" }),
    ["done", "done", "active", "todo"]
  );
});

test("returned: ทุกขั้นเสร็จ ไม่มี active ค้าง", () => {
  const s = states({ ...base, status: "returned", sentDate: "2026-08-02T00:00:00.000Z", returnedDate: "2026-08-09T00:00:00.000Z" });
  assert.deepEqual(s, ["done", "done", "done", "done"]);
});

test("cancelled: เหลือ 2 ขั้น ไม่หลอกว่ายังเดินต่อได้", () => {
  const steps = buildRepairSteps({ ...base, status: "cancelled" });
  assert.deepEqual(steps.map((s) => s.key), ["open", "cancel"]);
  assert.ok(!steps.some((s) => s.state === "active"));
});

test("ป้ายขั้นที่สองต่างตามชนิดใบ", () => {
  assert.equal(sentStepLabel("repair"), "ส่งซ่อม");
  assert.equal(sentStepLabel("claim"), "ส่งเคลม");
  assert.equal(sentStepLabel("internal"), "เริ่มซ่อม");
});

test("ขั้น 'กำลังดำเนินการ' ไม่มีเวลาในระบบ — ต้องเป็น null ห้ามเดา", () => {
  const steps = buildRepairSteps({ ...base, status: "in_progress", sentDate: "2026-08-02T00:00:00.000Z" });
  assert.equal(steps[2].at, null);
});

test("ชื่อร้าน/ช่างติดไปกับขั้นที่เกี่ยวข้อง", () => {
  const steps = buildRepairSteps({ ...base, vendorName: "ร้าน ก", technicianName: "ช่างเอ" });
  assert.equal(steps[1].sub, "ร้าน ก");
  assert.equal(steps[2].sub, "ช่างเอ");
});

test("tone: returned=done · cancelled=dead · อื่น=pending", () => {
  assert.equal(repairTone("returned"), "done");
  assert.equal(repairTone("cancelled"), "dead");
  assert.equal(repairTone("in_progress"), "pending");
});

test("headline ของซ่อมภายในไม่พูดถึงร้าน", () => {
  assert.match(repairHeadline({ ...base, type: "internal", status: "in_progress" }), /ทีม IT/);
  assert.match(repairHeadline({ ...base, status: "in_progress" }), /ที่ร้าน/);
});
