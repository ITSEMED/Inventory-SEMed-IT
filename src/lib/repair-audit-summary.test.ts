import test from "node:test";
import assert from "node:assert/strict";
import { humanizeRepairAuditSummary, auditActorName } from "./repair-audit-summary";

test("แปลงรหัสสถานะดิบเป็นป้ายไทย", () => {
  assert.equal(humanizeRepairAuditSummary("แก้ไขใบซ่อม: สถานะ: in_progress→waiting_parts"), "แก้ไขใบซ่อม: สถานะ: กำลังซ่อม→รออะไหล่");
});
test("ไม่แตะข้อความที่ไม่มีรหัสสถานะ และ summary ว่างได้ '-'", () => {
  assert.equal(humanizeRepairAuditSummary("รับคืนจากซ่อม"), "รับคืนจากซ่อม");
  assert.equal(humanizeRepairAuditSummary(null), "-");
});
test("ชื่อผู้ทำรายการ: เจอ→ชื่อ, ไม่เจอ→อีเมล, ไม่มี→ระบบ", () => {
  assert.equal(auditActorName({ "a@x": "สมชาย" }, "a@x"), "สมชาย");
  assert.equal(auditActorName({}, "b@x"), "b@x");
  assert.equal(auditActorName({}, null), "ระบบ");
});
