import { test } from "node:test";
import assert from "node:assert/strict";
import {
  openRepairBlockedReason, issueBlockedReason, returnBlockedReason, sendToRepairBlockedReason,
  returnFromRepairBlockedReason, planBulkStatusChange,
} from "./status-guards";

test("เปิดใบซ่อม: ห้ามเครื่องที่ปลดระวาง/สูญหาย/โอนออกแล้ว", () => {
  for (const s of ["retired", "lost", "transferred"]) assert.ok(openRepairBlockedReason(s));
  for (const s of ["active", "spare", "repair"]) assert.equal(openRepairBlockedReason(s), null);
});

test("เบิก: ห้ามเครื่องที่อยู่ระหว่างซ่อม", () => {
  assert.ok(issueBlockedReason("repair"));
  assert.equal(issueBlockedReason("spare"), null);
  assert.equal(issueBlockedReason("transferred"), null); // ย้อนการโอนออกด้วยการเบิกใหม่ได้ตามเดิม
});

test("คืนเข้าคลัง: ห้ามเครื่องซ่อม และไม่ลงซ้ำถ้าอยู่คลังเดียวกันแล้ว", () => {
  assert.ok(returnBlockedReason({ status: "repair", assignedTo: 1, location: "x" }, "คลัง IT"));
  assert.ok(returnBlockedReason({ status: "spare", assignedTo: null, location: "คลัง IT" }, "คลัง IT"));
  assert.equal(returnBlockedReason({ status: "spare", assignedTo: null, location: "ห้อง 3" }, "คลัง IT"), null);
  assert.equal(returnBlockedReason({ status: "active", assignedTo: 5, location: "คลัง IT" }, "คลัง IT"), null);
});

test("ส่งซ่อม/รับกลับแบบไม่มีใบ: ต้องอยู่สถานะที่ถูกต้อง", () => {
  assert.ok(sendToRepairBlockedReason("repair"));
  assert.ok(sendToRepairBlockedReason("retired"));
  assert.equal(sendToRepairBlockedReason("active"), null);
  assert.ok(returnFromRepairBlockedReason("spare"));
  assert.equal(returnFromRepairBlockedReason("repair"), null);
});

test("เปลี่ยนสถานะหลายเครื่อง: ปฏิเสธ active/transferred และเครื่องที่มีใบซ่อมเปิด, ข้ามเครื่องที่สถานะเดิม", () => {
  assert.ok(planBulkStatusChange([], "active").error);
  assert.ok(planBulkStatusChange([], "transferred").error);
  const rows = [
    { id: 1, assetId: "A1", status: "spare", hasOpenTicket: false },
    { id: 2, assetId: "A2", status: "retired", hasOpenTicket: false },
    { id: 3, assetId: "A3", status: "active", hasOpenTicket: false },
  ];
  assert.deepEqual(planBulkStatusChange(rows, "retired"), { error: null, targets: [1, 3] });
  const withTicket = [...rows, { id: 4, assetId: "A4", status: "repair", hasOpenTicket: true }];
  const r = planBulkStatusChange(withTicket, "spare");
  assert.ok(r.error?.includes("A4"));
  assert.deepEqual(r.targets, []);
});
