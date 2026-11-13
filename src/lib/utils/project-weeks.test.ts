import test from "node:test";
import assert from "node:assert/strict";
import {
  MONTHS_TH, SLOTS_PER_YEAR, beToCe, weekOfMonth, slotOf, monthOfSlot, weekOfSlot,
  slotLabel, slotOfIsoDate, planSlots, currentSlot, groupRuns, currentBudgetYearBE,
} from "./project-weeks";

// ── การแบ่งสัปดาห์ในเดือน ────────────────────────────────────────────────────

test("weekOfMonth: แบ่งตามวันที่ 1–7 / 8–14 / 15–21 / 22+", () => {
  assert.equal(weekOfMonth(1), 0);
  assert.equal(weekOfMonth(7), 0);
  assert.equal(weekOfMonth(8), 1);
  assert.equal(weekOfMonth(14), 1);
  assert.equal(weekOfMonth(15), 2);
  assert.equal(weekOfMonth(21), 2);
  assert.equal(weekOfMonth(22), 3);
});

test("weekOfMonth: วันที่ 29–31 ต้องตกอยู่ W4 ไม่ล้นไปเป็นสัปดาห์ที่ 5", () => {
  assert.equal(weekOfMonth(28), 3);
  assert.equal(weekOfMonth(29), 3, "29 ต้องไม่กลายเป็น W5");
  assert.equal(weekOfMonth(30), 3);
  assert.equal(weekOfMonth(31), 3, "31 ต้องไม่กลายเป็น W5 — ไม่งั้น slot ล้นออกนอกเดือน");
});

// ── slot ↔ เดือน/สัปดาห์ ─────────────────────────────────────────────────────

test("slot เดินจาก ม.ค. W1 = 0 ถึง ธ.ค. W4 = 47", () => {
  assert.equal(slotOf(0, 0), 0);
  assert.equal(slotOf(11, 3), SLOTS_PER_YEAR - 1);
  assert.equal(SLOTS_PER_YEAR, 48);
});

test("monthOfSlot / weekOfSlot: แปลงกลับได้ตรงกันทุกช่อง", () => {
  for (let s = 0; s < SLOTS_PER_YEAR; s++) {
    assert.equal(slotOf(monthOfSlot(s), weekOfSlot(s)), s, `slot ${s} แปลงกลับไม่ตรง`);
  }
});

test("slotLabel: อ่านเป็นภาษาคน", () => {
  assert.equal(slotLabel(0), "ม.ค. W1");
  assert.equal(slotLabel(30), "ส.ค. W3");
  assert.equal(slotLabel(47), "ธ.ค. W4");
  assert.equal(MONTHS_TH.length, 12);
});

test("beToCe: พ.ศ. → ค.ศ.", () => {
  assert.equal(beToCe(2569), 2026);
});

// ── วันที่เดี่ยว → slot ──────────────────────────────────────────────────────

test("slotOfIsoDate: อยู่ในปีที่ดู → ได้ slot", () => {
  assert.equal(slotOfIsoDate("2026-01-01", 2026), 0);
  assert.equal(slotOfIsoDate("2026-08-20", 2026), slotOf(7, 2), "20 ส.ค. = ส.ค. W3");
  assert.equal(slotOfIsoDate("2026-12-31", 2026), 47);
});

test("slotOfIsoDate: คนละปี → null (ห้ามเดาว่าอยู่ช่องไหน)", () => {
  assert.equal(slotOfIsoDate("2025-08-20", 2026), null);
  assert.equal(slotOfIsoDate("2027-01-01", 2026), null);
});

test("slotOfIsoDate: รับ timestamp เต็มได้ และค่าที่ใช้ไม่ได้คืน null", () => {
  assert.equal(slotOfIsoDate("2026-03-05T00:00:00.000Z", 2026), slotOf(2, 0));
  assert.equal(slotOfIsoDate("", 2026), null);
  assert.equal(slotOfIsoDate(null, 2026), null);
  assert.equal(slotOfIsoDate("ไม่ใช่วันที่", 2026), null);
  assert.equal(slotOfIsoDate("2026-13-01", 2026), null, "เดือน 13 ไม่มีจริง");
});

// ── ช่วงแผน ─────────────────────────────────────────────────────────────────

test("planSlots: ช่วงปกติในปีเดียวกัน", () => {
  // 5 ม.ค. (W1) – 27 ก.พ. (W4) = slot 0..7
  const r = planSlots("2026-01-05", "2026-02-27", 2026);
  assert.equal(r.startSlot, 0);
  assert.equal(r.endSlot, 7);
  assert.deepEqual(r.slots, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(r.overflowBefore, false);
  assert.equal(r.overflowAfter, false);
});

test("planSlots: เริ่มและจบในสัปดาห์เดียวกัน → ได้ช่องเดียว ไม่ใช่ช่องว่าง", () => {
  const r = planSlots("2026-05-02", "2026-05-06", 2026);
  assert.deepEqual(r.slots, [slotOf(4, 0)]);
});

test("planSlots: กรอกวันสลับช่อง → สลับให้ ไม่คืนว่างเงียบ ๆ", () => {
  const swapped = planSlots("2026-02-27", "2026-01-05", 2026);
  const normal = planSlots("2026-01-05", "2026-02-27", 2026);
  assert.deepEqual(swapped.slots, normal.slots);
});

test("planSlots: กิจกรรมข้ามปี → ตัดเหลือเฉพาะส่วนในปีนี้ + ตั้งธง overflow", () => {
  // เริ่มปีก่อน จบกลางปีนี้
  const a = planSlots("2025-11-10", "2026-03-15", 2026);
  assert.equal(a.startSlot, 0, "ต้องเริ่มนับที่ ม.ค. W1 ของปีที่ดู");
  assert.equal(a.endSlot, slotOf(2, 2));
  assert.equal(a.overflowBefore, true);
  assert.equal(a.overflowAfter, false);

  // เริ่มกลางปีนี้ จบปีหน้า
  const b = planSlots("2026-11-10", "2027-03-15", 2026);
  assert.equal(b.startSlot, slotOf(10, 1));
  assert.equal(b.endSlot, 47, "ต้องจบที่ ธ.ค. W4 ของปีที่ดู");
  assert.equal(b.overflowBefore, false);
  assert.equal(b.overflowAfter, true);

  // คร่อมทั้งปี
  const c = planSlots("2025-06-01", "2027-06-01", 2026);
  assert.equal(c.slots.length, SLOTS_PER_YEAR, "ต้องเต็มทั้ง 48 ช่อง");
  assert.equal(c.overflowBefore, true);
  assert.equal(c.overflowAfter, true);
});

test("planSlots: ไม่คาบเกี่ยวปีที่ดูเลย → ว่าง และไม่ตั้งธง (ไม่มีของให้ชี้ว่าอยู่นอกจอ)", () => {
  const past = planSlots("2024-01-01", "2024-12-31", 2026);
  assert.deepEqual(past.slots, []);
  assert.equal(past.startSlot, null);
  assert.equal(past.overflowBefore, false);
  assert.equal(past.overflowAfter, false);

  const future = planSlots("2028-01-01", "2028-12-31", 2026);
  assert.deepEqual(future.slots, []);
});

test("planSlots: ไม่มีวันที่ → ว่าง ไม่ระเบิด", () => {
  assert.deepEqual(planSlots(null, "2026-01-05", 2026).slots, []);
  assert.deepEqual(planSlots("2026-01-05", null, 2026).slots, []);
  assert.deepEqual(planSlots(null, null, 2026).slots, []);
});

// ── สัปดาห์ปัจจุบัน ─────────────────────────────────────────────────────────

test("currentSlot: วันนี้อยู่ในปีที่ดู → ได้ช่อง", () => {
  assert.equal(currentSlot(new Date(2026, 7, 20), 2026), slotOf(7, 2), "20 ส.ค. 2026 = ส.ค. W3");
  assert.equal(currentSlot(new Date(2026, 0, 1), 2026), 0);
});

test("currentSlot: เปิดดูแผนคนละปี → null (ห้ามลากเส้นสัปดาห์ปัจจุบันมั่ว)", () => {
  assert.equal(currentSlot(new Date(2026, 7, 20), 2027), null);
  assert.equal(currentSlot(new Date(2026, 7, 20), 2025), null);
});

// ── รวมช่องติดกันเป็นช่วงต่อเนื่อง (ใช้วาดแท่งไทม์ไลน์ทั้งบนจอและใน PDF — wayfinder #43) ──────

test("groupRuns: ว่าง → ว่าง", () => {
  assert.deepEqual(groupRuns([]), []);
});

test("groupRuns: ช่องเดียว → run เดียว จุดเริ่ม=จุดจบ", () => {
  assert.deepEqual(groupRuns([5]), [{ start: 5, end: 5 }]);
});

test("groupRuns: ช่องติดกันทั้งหมด → รวมเป็น run เดียว", () => {
  assert.deepEqual(groupRuns([0, 1, 2, 3]), [{ start: 0, end: 3 }]);
});

test("groupRuns: มีช่องว่างคั่น → แยกเป็นหลาย run", () => {
  assert.deepEqual(groupRuns([0, 1, 5, 6, 7, 10]), [{ start: 0, end: 1 }, { start: 5, end: 7 }, { start: 10, end: 10 }]);
});

// ── ปีของโมดูลงบ (ปีปฏิทินตามเวลาไทย) ────────────────────────────────────────

test("currentBudgetYearBE: ขึ้นปีใหม่ตอน 00:00 น. ของ 1 ม.ค. ตามเวลาไทย ไม่ใช่ UTC", () => {
  assert.equal(currentBudgetYearBE(new Date("2026-12-31T16:59:00.000Z")), 2569); // 31 ธ.ค. 23:59 น.
  assert.equal(currentBudgetYearBE(new Date("2026-12-31T17:00:00.000Z")), 2570); // 1 ม.ค. 00:00 น.
});

test("currentBudgetYearBE: ต.ค.–ธ.ค. ยังเป็นปีเดิม (ไม่พลิกแบบปีงบ ต.ค.–ก.ย.)", () => {
  assert.equal(currentBudgetYearBE(new Date("2026-11-13T05:00:00.000Z")), 2569);
  assert.equal(currentBudgetYearBE(new Date("2026-10-01")), 2569);
});
