import { test } from "node:test";
import assert from "node:assert/strict";
import { planUnassign } from "./unassign-plan";

test("พนักงานลาออก: ชิ้นที่ใช้งาน/สำรองกลับคลัง, ชิ้นที่ซ่อม/ปลดระวาง/สูญหายคงสถานะเดิม", () => {
  assert.equal(planUnassign("active").toStock, true);
  assert.equal(planUnassign("spare").toStock, true);
  for (const s of ["repair", "retired", "lost", "transferred"]) assert.equal(planUnassign(s).toStock, false);
});
