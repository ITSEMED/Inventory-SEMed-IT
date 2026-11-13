import { test } from "node:test";
import { DEFAULT_POLICY } from "@/lib/policy/policy.pure";
import assert from "node:assert/strict";
import {
  buildAlertKey, isSuppressed, validateAckInput, MAX_STATE_SNOOZE_DAYS,
} from "./ack-key";
import { conditionHash } from "./ack-hash";

const NOW = new Date("2026-08-02T03:00:00.000Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86400000);

// ── รหัสสังเคราะห์ ───────────────────────────────────────────────────────────

test("buildAlertKey: state ไม่มี bucket — ปัญหาเดียวคือรหัสเดียว", () => {
  assert.equal(buildAlertKey("noOwner", 1234, null, DEFAULT_POLICY.escalationDays), "noOwner:asset:1234");
  assert.equal(buildAlertKey("overdueRepair", 7, -3, DEFAULT_POLICY.escalationDays), "overdueRepair:ticket:7");
});

test("buildAlertKey: countdown แยกตาม bucket — รับทราบตอน 90 วันต้องไม่กลบตอน 30 วัน", () => {
  assert.equal(buildAlertKey("warranty", 1234, 88, DEFAULT_POLICY.escalationDays), "warranty:asset:1234:b90");
  assert.equal(buildAlertKey("warranty", 1234, 29, DEFAULT_POLICY.escalationDays), "warranty:asset:1234:b30");
  assert.notEqual(buildAlertKey("warranty", 1234, 88, DEFAULT_POLICY.escalationDays), buildAlertKey("warranty", 1234, 29, DEFAULT_POLICY.escalationDays));
});

test("buildAlertKey: countdown ที่ยังไม่แตะเกณฑ์ไหนเลยได้รหัสของตัวเอง ไม่ไปชนกับ bucket จริง", () => {
  assert.equal(buildAlertKey("warranty", 1234, 120, DEFAULT_POLICY.escalationDays), "warranty:asset:1234:bnone");
  assert.equal(buildAlertKey("sim", 9, null, DEFAULT_POLICY.escalationDays), "sim:asset:9:bnone");
});

test("buildAlertKey: entity มาจาก registry ไม่ใช่เดาเอง", () => {
  assert.ok(buildAlertKey("outOfStock", 3, 0, DEFAULT_POLICY.escalationDays).startsWith("outOfStock:stock:"));
  assert.ok(buildAlertKey("overdueLoan", 3, -1, DEFAULT_POLICY.escalationDays).startsWith("overdueLoan:loan:"));
  assert.ok(buildAlertKey("componentWarranty", 3, 10, DEFAULT_POLICY.escalationDays).startsWith("componentWarranty:component:"));
});

test("buildAlertKey: ยาวไม่เกินความกว้างคอลัมน์ (VarChar 120)", () => {
  assert.ok(buildAlertKey("componentWarranty", 999999999, 1, DEFAULT_POLICY.escalationDays).length <= 120);
});

// ── ลายนิ้วมือเงื่อนไข ───────────────────────────────────────────────────────

test("conditionHash: เงื่อนไขเดิมได้ค่าเดิม เงื่อนไขเปลี่ยนได้ค่าใหม่", () => {
  assert.equal(conditionHash("2027-01-31"), conditionHash("2027-01-31"));
  assert.notEqual(conditionHash("2027-01-31"), conditionHash("2028-01-31"));
});

test("conditionHash: ยาวคงที่ 64 ตัว ใส่ VarChar(64) ได้พอดี", () => {
  assert.equal(conditionHash("").length, 64);
  assert.equal(conditionHash("x".repeat(5000)).length, 64);
});

// ── ตัดสินว่ากลบหรือไม่ ──────────────────────────────────────────────────────

test("isSuppressed: ไม่มี ack = ไม่กลบ", () => {
  assert.equal(isSuppressed(undefined, "abc", NOW), false);
});

test("isSuppressed: รับทราบไม่มีกำหนด = กลบตลอด (เฉพาะ bucket นี้)", () => {
  assert.equal(isSuppressed({ conditionHash: "abc", snoozeUntil: null }, "abc", NOW), true);
});

test("isSuppressed: พักไว้แล้วยังไม่ถึงกำหนด = กลบ · ถึงกำหนดแล้ว = กลับมาเตือน", () => {
  assert.equal(isSuppressed({ conditionHash: "abc", snoozeUntil: days(1) }, "abc", NOW), true);
  assert.equal(isSuppressed({ conditionHash: "abc", snoozeUntil: days(-1) }, "abc", NOW), false);
  assert.equal(isSuppressed({ conditionHash: "abc", snoozeUntil: NOW }, "abc", NOW), false);
});

test("isSuppressed: เงื่อนไขเปลี่ยน (ต่อประกันแล้ว) ack เดิมหมดผลทันที", () => {
  assert.equal(isSuppressed({ conditionHash: "old", snoozeUntil: null }, "new", NOW), false);
});

// ── กติกาการปิดเตือน (บังคับที่ server action) ───────────────────────────────

test("validateAckInput: countdown ปิดถาวรได้ เพราะมันกลับมาเองที่เกณฑ์ถัดไป", () => {
  assert.deepEqual(validateAckInput("warranty", null, "", NOW), { ok: true });
});

test("validateAckInput: state ปิดถาวรไม่ได้ — เท่ากับซ่อนการละเมิด integrity ตลอดกาล", () => {
  const r = validateAckInput("noOwner", null, "รอผู้จัดการยืนยัน", NOW);
  assert.equal(r.ok, false);
});

test("validateAckInput: state ต้องกรอกเหตุผล", () => {
  assert.equal(validateAckInput("noOwner", days(7), "   ", NOW).ok, false);
  assert.equal(validateAckInput("noOwner", days(7), "รอผู้จัดการยืนยัน", NOW).ok, true);
});

test(`validateAckInput: state พักได้ไม่เกิน ${MAX_STATE_SNOOZE_DAYS} วัน`, () => {
  assert.equal(validateAckInput("noOwner", days(MAX_STATE_SNOOZE_DAYS - 1), "เหตุผล", NOW).ok, true);
  assert.equal(validateAckInput("noOwner", days(MAX_STATE_SNOOZE_DAYS + 1), "เหตุผล", NOW).ok, false);
});

test("validateAckInput: พักย้อนหลังไม่ได้ (ไม่มีผลอะไรนอกจากทำให้ข้อมูลสับสน)", () => {
  assert.equal(validateAckInput("noOwner", days(-1), "เหตุผล", NOW).ok, false);
  assert.equal(validateAckInput("warranty", days(-1), "", NOW).ok, false);
});

test("validateAckInput: หมวดที่ไม่รู้จักต้องถูกปฏิเสธ ไม่ใช่ปล่อยผ่าน", () => {
  assert.equal(validateAckInput("ไม่มีหมวดนี้" as never, null, "", NOW).ok, false);
});
