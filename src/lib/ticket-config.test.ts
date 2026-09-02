import { test } from "node:test";
import assert from "node:assert/strict";
import { lockedTicketFieldOptions, PRIORITY_KEYS } from "./ticket-config";

// เกิดจากบั๊กจริง 2569-09-02: options ของฟิลด์ "ความเร่งด่วน" ถูกแก้ผ่าน /settings/ticket-form
// เป็นข้อความไทยตรงๆ (['ไม่ด่วน','ธรรมดา','ด่วนที่สุด']) แทนที่จะเป็น ["low","medium","high"] ที่
// api/report-issue/route.ts ผูก enum ไว้ — ผู้แจ้งเลือกความเร่งด่วนแล้วแต่โดนเด้ง
// "กรุณาเลือกความเร่งด่วน" อยู่ดี เพราะค่าที่ส่งไปไม่ตรงกับที่ server รับ

test("lockedTicketFieldOptions: priority ต้องล็อกกลับเป็น low/medium/high เสมอ", () => {
  assert.deepEqual(lockedTicketFieldOptions("priority"), ["low", "medium", "high"]);
  assert.deepEqual(lockedTicketFieldOptions("priority"), PRIORITY_KEYS);
});

test("lockedTicketFieldOptions: ฟิลด์อื่นไม่ถูกล็อก (options อิสระตามปกติ)", () => {
  assert.equal(lockedTicketFieldOptions("problemTypes"), null);
  assert.equal(lockedTicketFieldOptions("location"), null);
  assert.equal(lockedTicketFieldOptions(null), null);
});

test("lockedTicketFieldOptions: คืน array ใหม่ทุกครั้ง (caller แก้ทับไม่กระทบต้นฉบับ)", () => {
  const a = lockedTicketFieldOptions("priority");
  const b = lockedTicketFieldOptions("priority");
  assert.notEqual(a, b);
  assert.deepEqual(a, b);
});
