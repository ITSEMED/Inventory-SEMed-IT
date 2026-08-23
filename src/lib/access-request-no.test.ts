import test from "node:test";
import assert from "node:assert/strict";
import { accessRequestSearchPrefix, formatAccessRequestNo, parseAccessRequestSeq, nextAccessRequestSeq } from "./access-request-no";

test("accessRequestSearchPrefix: แยกตาม formNo ของแต่ละ kind", () => {
  assert.equal(accessRequestSearchPrefix("grant"), "FM-IT-01-");
  assert.equal(accessRequestSearchPrefix("modify"), "FM-IT-09-");
  assert.equal(accessRequestSearchPrefix("revoke"), "FM-IT-10-");
});

test("formatAccessRequestNo: ประกอบ formNo/revision/running ครบ เติมเลขนำหน้า 4 หลัก", () => {
  assert.equal(formatAccessRequestNo("grant", 5), "FM-IT-01-0-0005");
  assert.equal(formatAccessRequestNo("grant", 42), "FM-IT-01-0-0042");
  assert.equal(formatAccessRequestNo("grant", 12345), "FM-IT-01-0-12345");
});

test("parseAccessRequestSeq: อ่านเลขรันจากส่วนหลังขีดสุดท้ายเสมอ", () => {
  assert.equal(parseAccessRequestSeq("FM-IT-01-0-0007"), 7);
  // revision เปลี่ยนความยาวได้ (0 → 1 หลัก, 10 → 2 หลัก) — ต้องอ่านถูกไม่ว่า revision ยาวแค่ไหน
  assert.equal(parseAccessRequestSeq("FM-IT-01-10-0007"), 7);
  assert.equal(parseAccessRequestSeq("AR-20260822-0007"), 7); // เลขที่รูปแบบเก่าหลงเหลืออยู่ก็ต้อง parse ได้
  assert.equal(parseAccessRequestSeq("garbage"), 0);
});

test("nextAccessRequestSeq: เริ่มที่ 1 เมื่อยังไม่มีใบเลย", () => {
  assert.equal(nextAccessRequestSeq([]), 1);
});

test("nextAccessRequestSeq: บวกจากค่ามากสุด ไม่ใช่แค่ใบล่าสุดตามลำดับ", () => {
  assert.equal(nextAccessRequestSeq(["FM-IT-01-0-0007"]), 8);
  assert.equal(nextAccessRequestSeq(["FM-IT-01-0-0003", "FM-IT-01-0-0007", "FM-IT-01-0-0005"]), 8);
});

test("nextAccessRequestSeq: revision เปลี่ยนแล้วเลขรันต้องนับต่อ ไม่รีเซ็ต (docs/adr/0003)", () => {
  // revision 0 มีถึง 0087 แล้ว revision บวกเป็น 1 — คำขอถัดไปต้องได้ 0088 ไม่ใช่กลับไปเริ่ม 0001
  assert.equal(nextAccessRequestSeq(["FM-IT-01-0-0085", "FM-IT-01-0-0087", "FM-IT-01-0-0086"]), 88);
  assert.equal(nextAccessRequestSeq(["FM-IT-01-0-0087", "FM-IT-01-1-0088"]), 89);
});
