import { test } from "node:test";
import assert from "node:assert/strict";
import { repairTicketPartsBlockReason } from "./repair-status";

test("repairTicketPartsBlockReason: ใบที่ยังเปิดอยู่เบิกอะไหล่ได้", () => {
  for (const status of ["open", "in_progress", "waiting_parts"] as const) {
    assert.equal(repairTicketPartsBlockReason({ status, deletedAt: null }), null);
  }
});

test("repairTicketPartsBlockReason: ยกเลิก / รับคืนแล้ว / ลบแล้ว / ไม่พบ — บล็อก", () => {
  assert.ok(repairTicketPartsBlockReason({ status: "cancelled", deletedAt: null }));
  assert.ok(repairTicketPartsBlockReason({ status: "returned", deletedAt: null }));
  assert.ok(repairTicketPartsBlockReason({ status: "open", deletedAt: new Date() }));
  assert.ok(repairTicketPartsBlockReason(null));
});
