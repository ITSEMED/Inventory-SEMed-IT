import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_BUSINESS_HOURS } from "@/lib/business-hours";
import { computePriority, resolveDueDate, respondDueDate, type PriorityLevel } from "./request-priority";

const L: PriorityLevel[] = ["low", "medium", "high"];
const RANK: Record<PriorityLevel, number> = { low: 1, medium: 2, high: 3 };

// ตารางที่ตกลงกับผู้ใช้ 2569-09-21 — เขียนไว้เป็นค่าคาดหวังตรง ๆ กันสูตรถูกแก้แล้วตารางเปลี่ยนเงียบ ๆ
const EXPECTED: Record<string, PriorityLevel> = {
  "high|high": "high",
  "high|medium": "high",
  "high|low": "medium",
  "medium|high": "high",
  "medium|medium": "medium",
  "medium|low": "low",
  "low|high": "medium",
  "low|medium": "low",
  "low|low": "low",
};

test("ตาราง 3x3 ครบทุกช่องตรงตามที่ตกลงไว้", () => {
  for (const impact of L) {
    for (const urgency of L) {
      assert.equal(computePriority(impact, urgency), EXPECTED[`${impact}|${urgency}`], `${impact} x ${urgency}`);
    }
  }
});

test("ตารางคือค่าเฉลี่ยสองแกน ปัดขึ้นเมื่อมีแกนไหนเป็นสูง ปัดลงเมื่อไม่มีเลย", () => {
  for (const impact of L) {
    for (const urgency of L) {
      const avg = (RANK[impact] + RANK[urgency]) / 2;
      const anyHigh = impact === "high" || urgency === "high";
      const expected = L[(anyHigh ? Math.ceil(avg) : Math.floor(avg)) - 1]!;
      assert.equal(computePriority(impact, urgency), expected, `${impact} x ${urgency}`);
    }
  }
});

test("urgency ยังไม่ประเมิน (null/undefined) → ผลเท่ากับ impact ทุกช่อง (ใบเก่าจึงไม่ขยับ)", () => {
  for (const impact of L) {
    assert.equal(computePriority(impact, null), impact, `${impact} x null`);
    assert.equal(computePriority(impact, undefined), impact, `${impact} x undefined`);
    // และต้องเท่ากับการประเมินว่า "ปานกลาง" เป๊ะ — เป็นคุณสมบัติที่ backfill ทั้งระบบพึ่งพาอยู่
    assert.equal(computePriority(impact, null), computePriority(impact, "medium"), impact);
  }
});

test("เสียงผู้แจ้งไม่ถูกกลบ: ผลกระทบสูง ต่อให้ IT บอกว่าไม่ลามเลย ก็ไม่ตกไปถึงต่ำ", () => {
  assert.equal(computePriority("high", "low"), "medium");
});

test("ความเห็น IT มีน้ำหนักจริง: ผลกระทบต่ำแต่ลามแน่ ต้องขึ้นมาถึงปานกลาง", () => {
  assert.equal(computePriority("low", "high"), "medium");
});

// ── กฎเลื่อนฐานเส้นตาย (docs/adr/0018) ────────────────────────────────────────
// วันจันทร์ 21 ก.ย. 2569 (2026-09-21) เวลาไทย · DEFAULT_BUSINESS_HOURS = จ.-ส. 08:00-17:00 ไม่มีพัก

test("resolveDueDate: ไม่เคยเปลี่ยนระดับ → เท่ากับ createdAt + SLA ตามปกติ", () => {
  const created = new Date("2026-09-21T02:00:00.000Z"); // 09:00 ไทย
  const due = resolveDueDate(created, 240, null, DEFAULT_BUSINESS_HOURS);
  assert.equal(due.toISOString(), "2026-09-21T06:00:00.000Z"); // 13:00 ไทย
});

test("resolveDueDate: ยกระดับตอนที่เส้นตายใหม่ผ่านไปแล้ว → ได้เวลาเต็มนับจากตอนยกระดับ", () => {
  const created = new Date("2026-09-21T02:00:00.000Z"); // 09:00 ไทย, เดิมปานกลาง
  const changed = new Date("2026-09-21T06:00:00.000Z"); // 13:00 ไทย ยกเป็นสูง (SLA 60 นาที)
  // ถ้าไม่มีกฎนี้: 09:00 + 60 = 10:00 ซึ่งผ่านไปแล้ว → ใบเกิน SLA ทันทีที่พูดความจริง
  const due = resolveDueDate(created, 60, changed, DEFAULT_BUSINESS_HOURS);
  assert.equal(due.toISOString(), "2026-09-21T07:00:00.000Z"); // 14:00 ไทย
});

test("resolveDueDate: ยกระดับก่อนเส้นตายเดิมจะถึง → ไม่บวกเวลาให้ฟรี", () => {
  const created = new Date("2026-09-21T02:00:00.000Z"); // 09:00 ไทย
  const changed = new Date("2026-09-21T02:05:00.000Z"); // 09:05 ไทย
  const due = resolveDueDate(created, 60, changed, DEFAULT_BUSINESS_HOURS);
  assert.equal(due.toISOString(), "2026-09-21T03:00:00.000Z"); // ยังเป็น 10:00 ไทยเหมือนเดิม
});

test("resolveDueDate: ลดระดับไม่เคยเข้าเงื่อนไขเลื่อนฐาน (ใช้หนีเกินกำหนดไม่ได้)", () => {
  const created = new Date("2026-09-21T02:00:00.000Z");
  const changed = new Date("2026-09-21T09:00:00.000Z"); // 16:00 ไทย ลดเป็นต่ำ (SLA 480 นาที)
  const due = resolveDueDate(created, 480, changed, DEFAULT_BUSINESS_HOURS);
  const plain = resolveDueDate(created, 480, null, DEFAULT_BUSINESS_HOURS);
  assert.equal(due.toISOString(), plain.toISOString());
});

test("respondDueDate: ไม่เลื่อนฐาน — ปล่อยให้ใบที่ไม่มีใครแตะนาน ๆ ยังนับว่าตอบรับช้า", () => {
  const created = new Date("2026-09-21T02:00:00.000Z"); // 09:00 ไทย
  const changed = new Date("2026-09-21T07:00:00.000Z"); // 14:00 ไทย เพิ่งมีคนแตะครั้งแรก
  const due = respondDueDate(created, 30, changed, changed, DEFAULT_BUSINESS_HOURS);
  assert.equal(due.toISOString(), "2026-09-21T02:30:00.000Z"); // ยังเป็น 09:30 ไทย → สายจริง
});

test("respondDueDate: ยกระดับหลังรับเรื่องแล้ว ต้องไม่ย้อนทำให้การรับเรื่องนั้นสาย", () => {
  const created = new Date("2026-09-21T02:00:00.000Z"); // 09:00 ไทย
  const responded = new Date("2026-09-21T02:45:00.000Z"); // 09:45 รับเรื่อง (ปานกลาง เกณฑ์ 60 น. → ทัน)
  const changed = new Date("2026-09-22T02:00:00.000Z"); // วันถัดมา ยกเป็นสูง (เกณฑ์ 30 น.)
  const due = respondDueDate(created, 30, changed, responded, DEFAULT_BUSINESS_HOURS);
  assert.ok(due.getTime() >= responded.getTime(), "เส้นตายต้องไม่ต่ำกว่าเวลาที่รับเรื่องไปแล้ว");
});
