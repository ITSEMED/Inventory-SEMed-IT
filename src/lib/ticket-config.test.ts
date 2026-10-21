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

// ── SLA หน่วยนาที (2569-10-03) ─────────────────────────────────────────────
import { parseTicketConfig, TICKET_DEFAULTS, SLA_MAX_MINUTES } from "./ticket-config";

test("parseTicketConfig: ไม่มีค่าเลย = ค่าเริ่มต้น (นาที) เท่าเดิมกับที่เคยเป็นชั่วโมง", () => {
  const c = parseTicketConfig({});
  assert.deepEqual(c.slaResolveMinutes, { high: 240, medium: 1440, low: 4320 });
  // ตอบรับ = ค่าที่ผู้ใช้กำหนด IT 60/120/240 (เดิม 60/240/480 ไม่ตรงกับ CLAUDE.md)
  assert.deepEqual(c.slaRespondMinutes, { high: 60, medium: 120, low: 240 });
  assert.equal(c.slaDefaultMinutes, 1440);
  assert.deepEqual(TICKET_DEFAULTS.slaResolveMinutes, c.slaResolveMinutes);
});

test("parseTicketConfig: key เดิม (ชั่วโมง) ยังอ่านได้ ×60 — ค่าที่เคยตั้งไว้ไม่หาย", () => {
  const c = parseTicketConfig({ ticket_sla_high: "6", ticket_sla_response_high: "2", ticket_sla_default: "10" });
  assert.equal(c.slaResolveMinutes.high, 360);
  assert.equal(c.slaRespondMinutes.high, 120);
  assert.equal(c.slaDefaultMinutes, 600);
});

test("parseTicketConfig: key ใหม่ (นาที) ชนะ key เดิม และตั้ง 30 นาทีได้", () => {
  const c = parseTicketConfig({ ticket_sla_response_high: "2", ticket_sla_respond_high_min: "30" });
  assert.equal(c.slaRespondMinutes.high, 30);
});

test("parseTicketConfig: ค่าเสีย → ตกไปขั้นถัดไป · clamp 1…เพดาน", () => {
  const c = parseTicketConfig({ ticket_sla_resolve_high_min: "abc", ticket_sla_high: "3", ticket_sla_resolve_low_min: "0", ticket_sla_resolve_medium_min: "99999999" });
  assert.equal(c.slaResolveMinutes.high, 180);
  assert.equal(c.slaResolveMinutes.low, 1);
  assert.equal(c.slaResolveMinutes.medium, SLA_MAX_MINUTES);
});
