import test from "node:test";
import assert from "node:assert/strict";
import { buildMaintenanceSteps, maintenanceTone, maintenanceHeadline } from "./maintenance-timeline";

const NOW = new Date("2026-08-03T10:00:00.000Z");

const base = {
  status: "open" as const,
  createdAt: "2026-08-01T09:00:00.000Z",
  visitDate: "2026-08-05T00:00:00.000Z",
};

const states = (i: Parameters<typeof buildMaintenanceSteps>[0]) =>
  buildMaintenanceSteps(i, NOW).map((s) => s.state);

test("ใบใหม่ที่ยังไม่ถึงวันนัด: ขั้นแรกกำลังทำ ที่เหลือรอ", () => {
  assert.deepEqual(states(base), ["active", "todo", "todo", "todo"]);
});

test("ถึงวันนัดแล้วแต่ยังไม่มีใครเซ็น: ขั้น 'ช่างเข้าทำงาน' กำลังทำ", () => {
  assert.deepEqual(
    states({ ...base, visitDate: "2026-08-02T00:00:00.000Z" }),
    ["done", "active", "todo", "todo"]
  );
});

test("วันนัด = วันนี้ ถือว่าถึงแล้ว (visitDate เก็บเป็น DATE ไม่มีเวลา)", () => {
  assert.equal(states({ ...base, visitDate: "2026-08-03T00:00:00.000Z" })[1], "active");
});

test("ช่างเซ็นแล้วแต่ยังไม่ปิดงาน: ขั้น 'เซ็นรับงาน' กำลังทำ", () => {
  assert.deepEqual(
    states({ ...base, visitDate: "2026-08-02T00:00:00.000Z", firstSignedAt: "2026-08-02T14:00:00.000Z", signerCount: 1 }),
    ["done", "done", "active", "todo"]
  );
});

test("ปิดงานแล้ว: ทุกขั้นเสร็จหมด แม้ไม่มีลายเซ็น (ใบเก่าที่ไม่ได้เก็บลายเซ็น)", () => {
  assert.deepEqual(
    states({ ...base, status: "completed", completedDate: "2026-08-06T00:00:00.000Z" }),
    ["done", "done", "done", "done"]
  );
});

test("ใบที่ยกเลิก: ไม่มีขั้นไหนเป็น active — งานหยุดแล้ว ไม่ได้กำลังทำ", () => {
  const s = states({ ...base, status: "cancelled" });
  assert.ok(!s.includes("active"));
  assert.deepEqual(s, ["done", "todo", "todo", "todo"]);
});

test("ห้ามเดาเวลา: ขั้นที่ไม่มีข้อมูลต้องเป็น null ไม่ใช่วันนี้", () => {
  const steps = buildMaintenanceSteps(base, NOW);
  assert.equal(steps[2].at, null); // ยังไม่มีใครเซ็น
  assert.equal(steps[3].at, null); // ยังไม่ปิดงาน
});

test("ปิดงานโดยไม่กรอกวันจบ → ใช้วันนัดแทน ไม่ปล่อยว่าง", () => {
  const steps = buildMaintenanceSteps({ ...base, status: "completed" }, NOW);
  assert.equal(steps[3].at?.toISOString(), new Date(base.visitDate).toISOString());
});

test("tone: completed=done · cancelled=dead · open=pending", () => {
  assert.equal(maintenanceTone("completed"), "done");
  assert.equal(maintenanceTone("cancelled"), "dead");
  assert.equal(maintenanceTone("open"), "pending");
});

test("headline บอกสิ่งที่ต้องทำต่อ ไม่ใช่แค่ชื่อสถานะ", () => {
  assert.match(maintenanceHeadline(base, NOW), /ยังไม่ถึงวันเข้าหน้างาน/);
  assert.match(maintenanceHeadline({ ...base, visitDate: "2026-08-02T00:00:00.000Z" }, NOW), /รอช่างเข้าหน้างาน/);
  assert.match(
    maintenanceHeadline({ ...base, visitDate: "2026-08-02T00:00:00.000Z", signerCount: 1 }, NOW),
    /รอลงอะไหล่/
  );
});

test("วันที่เสียไม่ทำให้พัง — ถือว่าไม่มีข้อมูล", () => {
  const steps = buildMaintenanceSteps({ ...base, visitDate: "ไม่ใช่วันที่" }, NOW);
  assert.equal(steps[1].state, "todo");
  assert.equal(steps[1].at, null);
});
