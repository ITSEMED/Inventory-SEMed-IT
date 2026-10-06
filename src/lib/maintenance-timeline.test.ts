import test from "node:test";
import assert from "node:assert/strict";
import { buildMaintenanceSteps, maintenanceTone, maintenanceHeadline, type TimelineRound } from "./maintenance-timeline";

const NOW = new Date("2026-08-03T10:00:00.000Z");

const round = (p: Partial<TimelineRound> & { roundNo: number; visitDate: string }): TimelineRound => ({
  outcome: "hold", ...p,
});

const base = {
  status: "open" as const,
  createdAt: "2026-08-01T09:00:00.000Z",
  rounds: [round({ roundNo: 1, visitDate: "2026-08-05" })],
};

const states = (i: Parameters<typeof buildMaintenanceSteps>[0]) =>
  buildMaintenanceSteps(i, NOW).map((s) => s.state);

test("ใบใหม่ที่ยังไม่ถึงวันนัด: ขั้นแรกกำลังทำ ที่เหลือรอ", () => {
  assert.deepEqual(states(base), ["active", "todo", "todo", "todo"]);
});

test("ถึงวันนัดแล้วแต่ยังไม่มีใครเซ็น: ขั้น 'ช่างเข้าทำงาน' กำลังทำ", () => {
  assert.deepEqual(
    states({ ...base, rounds: [round({ roundNo: 1, visitDate: "2026-08-02" })] }),
    ["done", "active", "todo", "todo"]
  );
});

test("วันนัด = วันนี้ ถือว่าถึงแล้ว (visitDate เก็บเป็น DATE ไม่มีเวลา)", () => {
  assert.equal(states({ ...base, rounds: [round({ roundNo: 1, visitDate: "2026-08-03" })] })[1], "active");
});

test("ช่างเข้างานก่อนวันนัด (มาเร็ว) ก็นับว่าเริ่มแล้ว", () => {
  assert.equal(
    states({ ...base, rounds: [round({ roundNo: 1, visitDate: "2026-08-20", startTime: "09:00" })] })[1],
    "active"
  );
});

test("ช่างเซ็นแล้วแต่ยังไม่ปิดงาน: ขั้น 'เซ็นรับงาน' กำลังทำ", () => {
  assert.deepEqual(
    states({ ...base, rounds: [round({ roundNo: 1, visitDate: "2026-08-02", signedAt: "2026-08-02T14:00:00.000Z" })] }),
    ["done", "done", "active", "todo"]
  );
});

test("หลายรอบ: รอบแรกเซ็นแล้วแต่รอบล่าสุดยังไม่เซ็น → ยังอยู่ที่ 'ช่างเข้าทำงาน' ไม่ข้ามไป 'เซ็นรับงาน'", () => {
  const rounds = [
    round({ roundNo: 1, visitDate: "2026-07-27", startTime: "09:30", endTime: "11:00", signedAt: "2026-07-27T04:04:00.000Z" }),
    round({ roundNo: 2, visitDate: "2026-08-03", startTime: "13:42" }),
  ];
  assert.deepEqual(states({ ...base, rounds }), ["done", "active", "todo", "todo"]);
  assert.equal(buildMaintenanceSteps({ ...base, rounds }, NOW)[2].at, null);
});

test("ปิดงานแล้ว: ทุกขั้นเสร็จหมด แม้ไม่มีลายเซ็น (ใบเก่าที่ไม่ได้เก็บลายเซ็น)", () => {
  assert.deepEqual(
    states({ ...base, status: "completed", completedDate: "2026-08-06" }),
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

test("ปิดงานโดยไม่กรอกวันจบ → ใช้วันของรอบสุดท้าย ไม่ใช่รอบแรก", () => {
  const steps = buildMaintenanceSteps({
    ...base, status: "completed",
    rounds: [round({ roundNo: 1, visitDate: "2026-08-01" }), round({ roundNo: 2, visitDate: "2026-08-03", outcome: "done" })],
  }, NOW);
  assert.equal(steps[3].at?.toISOString().slice(0, 10), "2026-08-03");
});

test("รอบมาไม่เรียงก็ต้องอ่านถูก — เรียงตาม roundNo ให้เอง", () => {
  const steps = buildMaintenanceSteps({
    ...base,
    rounds: [round({ roundNo: 2, visitDate: "2026-08-09" }), round({ roundNo: 1, visitDate: "2026-08-05" })],
  }, NOW);
  assert.equal(steps[1].at?.toISOString().slice(0, 10), "2026-08-05", "ขั้น 'ช่างเข้าทำงาน' ต้องใช้วันของรอบแรก");
});

test("tone: completed=done · cancelled=dead · open=pending", () => {
  assert.equal(maintenanceTone("completed"), "done");
  assert.equal(maintenanceTone("cancelled"), "dead");
  assert.equal(maintenanceTone("open"), "pending");
});

// ── ประโยคบนแถบหัว ──────────────────────────────────────────────────────────

test("headline บอกสิ่งที่ต้องทำต่อ ไม่ใช่แค่ชื่อสถานะ", () => {
  assert.match(maintenanceHeadline(base, NOW), /ยังไม่ถึงวัน/);
  assert.match(
    maintenanceHeadline({ ...base, rounds: [round({ roundNo: 1, visitDate: "2026-08-02" })] }, NOW),
    /รอช่างเข้าหน้างาน/
  );
});

test("headline บอกเวลานัดถ้ามี — ไม่ต้องเปิดดูรอบเอง", () => {
  assert.match(
    maintenanceHeadline({ ...base, rounds: [round({ roundNo: 1, visitDate: "2026-08-05", scheduledTime: "09:30" })] }, NOW),
    /เวลา 09:30/
  );
});

test("รอบล่าสุดจบแบบค้าง → headline บอกเหตุผลทันที (เคสหลักของงานหลายวัน)", () => {
  const h = maintenanceHeadline({
    ...base,
    rounds: [round({ roundNo: 1, visitDate: "2026-08-02", startTime: "09:00", endTime: "12:00", outcome: "hold", holdReason: "parts" })],
  }, NOW);
  assert.match(h, /รอบที่ 1 ยังไม่จบ/);
  assert.match(h, /รออะไหล่/);
  assert.match(h, /นัดช่างเข้ามาอีกรอบ/);
});

test("ค้างเพราะ 'อื่นๆ' → ใช้ข้อความที่พิมพ์เอง ไม่ใช่คำว่า 'อื่นๆ'", () => {
  const h = maintenanceHeadline({
    ...base,
    rounds: [round({ roundNo: 1, visitDate: "2026-08-02", endTime: "12:00", outcome: "hold", holdReason: "other", holdNote: "ไฟดับทั้งตึก" })],
  }, NOW);
  assert.match(h, /ไฟดับทั้งตึก/);
});

test("ปิดงานหลายรอบ → สรุปจำนวนรอบและเวลารวมที่ช่างอยู่หน้างาน", () => {
  const h = maintenanceHeadline({
    ...base, status: "completed",
    rounds: [
      round({ roundNo: 1, visitDate: "2026-08-01", startTime: "09:00", endTime: "12:00" }),
      round({ roundNo: 2, visitDate: "2026-08-03", startTime: "10:00", endTime: "17:00", outcome: "done" }),
    ],
  }, NOW);
  assert.match(h, /ช่างเข้า 2 รอบ/);
  assert.match(h, /รวม 10 ชม\./);
});

test("ปิดงานโดยไม่เคยกรอกเวลา → ไม่โม้ตัวเลขเวลารวม", () => {
  const h = maintenanceHeadline({ ...base, status: "completed" }, NOW);
  assert.match(h, /ปิดงานเรียบร้อย/);
  assert.ok(!/ชม\./.test(h), "ไม่มีข้อมูลเวลา ต้องไม่แสดงเวลารวม");
});

test("ใบที่ไม่มีรอบเลยต้องไม่พัง", () => {
  assert.deepEqual(states({ ...base, rounds: [] }), ["active", "todo", "todo", "todo"]);
  assert.match(maintenanceHeadline({ ...base, rounds: [] }, NOW), /ยังไม่มีรอบ/);
});
