import { test } from "node:test";
import assert from "node:assert/strict";
import { loanProgress } from "./loan-progress";

const d = (s: string) => new Date(s + "T00:00:00");
const base = { startDate: d("2026-07-31"), endDate: d("2026-08-05"), returnedAt: null as Date | null };

// ── ตัวเลขต้องตรงกับที่ดีไซน์ 2d / 2b กำหนดไว้ ──────────────────────────────

test("2d: ยืม 31 ก.ค.–5 ส.ค. วันนี้ 1 ส.ค. → ใช้ไป 1 จาก 5 วัน เหลือ 4", () => {
  const p = loanProgress({ ...base, status: "picked_up", now: d("2026-08-01") });
  assert.equal(p.tone, "ok");
  assert.equal(p.totalDays, 5);
  assert.equal(p.elapsedDays, 1);
  assert.equal(p.daysLeft, 4);
  assert.equal(p.daysOverdue, 0);
  assert.equal(p.pct, 20);
});

test("2b: วันนี้ 8 ส.ค. → เกิน 3 วัน · แถบแบ่ง 5 ใน 8 = 62.5% แล้วที่เหลือเป็นส่วนเกิน", () => {
  const p = loanProgress({ ...base, status: "picked_up", now: d("2026-08-08") });
  assert.equal(p.tone, "overdue");
  assert.equal(p.daysOverdue, 3);
  assert.equal(p.elapsedDays, 8);
  assert.equal(p.pct, 62.5);
  assert.equal(p.overflowPct, 37.5);
});

test("วันครบกำหนดพอดี ยังไม่ถือว่าเกิน", () => {
  const p = loanProgress({ ...base, status: "picked_up", now: d("2026-08-05") });
  assert.equal(p.tone, "due-soon");
  assert.equal(p.daysLeft, 0);
  assert.equal(p.daysOverdue, 0);
});

test("เหลือ 1 วัน = ใกล้ถึงกำหนด (โทนเหลือง) แต่ยังไม่แดง", () => {
  assert.equal(loanProgress({ ...base, status: "picked_up", now: d("2026-08-04") }).tone, "due-soon");
  assert.equal(loanProgress({ ...base, status: "picked_up", now: d("2026-08-03") }).tone, "ok");
});

// ── สถานะอื่น ───────────────────────────────────────────────────────────────

test("ยังไม่ส่งมอบ = ยังไม่เริ่มจับเวลา ไม่ควรโชว์ว่าใช้ไปกี่วัน", () => {
  for (const status of ["requested", "approved"] as const) {
    const p = loanProgress({ ...base, status, now: d("2026-08-08") });
    assert.equal(p.tone, "pending", status);
    assert.equal(p.showBar, false, status);
  }
});

test("คืนแล้วตรงเวลา = จบสวย ไม่ต้องเตือนอะไร", () => {
  const p = loanProgress({ ...base, status: "returned", returnedAt: d("2026-08-04"), now: d("2026-08-20") });
  assert.equal(p.tone, "returned");
  assert.equal(p.lateDays, 0);
});

test("คืนช้าต้องยังบอกว่าช้ากี่วัน แม้จะปิดเรื่องไปแล้ว", () => {
  const p = loanProgress({ ...base, status: "returned", returnedAt: d("2026-08-09"), now: d("2026-08-20") });
  assert.equal(p.tone, "returned-late");
  assert.equal(p.lateDays, 4);
});

test("ยกเลิกแล้วไม่นับเวลา ไม่ว่าจะเลยกำหนดไปเท่าไหร่", () => {
  const p = loanProgress({ ...base, status: "cancelled", now: d("2026-09-30") });
  assert.equal(p.tone, "cancelled");
  assert.equal(p.showBar, false);
});

// ── ขอบที่คำนวณพลาดง่าย ─────────────────────────────────────────────────────

test("ยืมวันเดียว (เริ่ม=ครบกำหนด) ต้องไม่หารด้วยศูนย์", () => {
  const p = loanProgress({ startDate: d("2026-08-05"), endDate: d("2026-08-05"), returnedAt: null, status: "picked_up", now: d("2026-08-05") });
  assert.equal(p.totalDays, 0);
  assert.ok(Number.isFinite(p.pct));
  assert.equal(p.tone, "due-soon");
});

test("ส่งมอบก่อนวันเริ่ม (คีย์ล่วงหน้า) ต้องไม่ได้เวลาติดลบ", () => {
  const p = loanProgress({ ...base, status: "picked_up", now: d("2026-07-20") });
  assert.equal(p.elapsedDays, 0);
  assert.equal(p.pct, 0);
});

test("เวลาระหว่างวันไม่ทำให้ตัวเลขเพี้ยน — นับเป็นวันเต็มจากเที่ยงคืน", () => {
  const a = loanProgress({ ...base, status: "picked_up", now: new Date("2026-08-01T08:00:00") });
  const b = loanProgress({ ...base, status: "picked_up", now: new Date("2026-08-01T23:59:00") });
  assert.equal(a.daysLeft, b.daysLeft);
  assert.equal(a.elapsedDays, b.elapsedDays);
});

// ── นับรวมทั้งสองปลาย (ใบยืม — ผู้ใช้ตัดสิน 2569-10-08) ─────────────────────────

test("inclusive: ยืม 1–2 ส.ค. = กำหนด 2 วัน · วันที่รับเครื่องนับเป็นวันที่ 1", () => {
  const p = loanProgress({ startDate: d("2026-08-01"), endDate: d("2026-08-02"), returnedAt: null, status: "picked_up", now: d("2026-08-01"), inclusive: true });
  assert.equal(p.totalDays, 2);
  assert.equal(p.elapsedDays, 1);
  assert.equal(p.daysLeft, 1);
  assert.equal(p.pct, 50);
});

test("inclusive: เกินกำหนด — ใช้ไป = กำหนด + วันที่เกิน", () => {
  const p = loanProgress({ startDate: d("2026-10-02"), endDate: d("2026-10-05"), returnedAt: null, status: "picked_up", now: d("2026-10-08"), inclusive: true });
  assert.equal(p.totalDays, 4);
  assert.equal(p.elapsedDays, 7);
  assert.equal(p.daysOverdue, 3);
  assert.equal(p.elapsedDays, p.totalDays + p.daysOverdue);
});

test("inclusive: คืนวันเดียวกับที่รับ = ใช้จริง 1 วัน ไม่ใช่ 0", () => {
  const p = loanProgress({ startDate: d("2026-08-01"), endDate: d("2026-08-02"), returnedAt: d("2026-08-01"), status: "returned", now: d("2026-08-20"), inclusive: true });
  assert.equal(p.elapsedDays, 1);
  assert.equal(p.totalDays, 2);
  assert.equal(p.tone, "returned");
});

test("inclusive: ยืมวันเดียว = กำหนด 1 วัน · ส่งมอบก่อนวันเริ่มไม่ติดลบ", () => {
  const one = loanProgress({ startDate: d("2026-08-05"), endDate: d("2026-08-05"), returnedAt: null, status: "picked_up", now: d("2026-08-05"), inclusive: true });
  assert.equal(one.totalDays, 1);
  assert.equal(one.elapsedDays, 1);
  assert.equal(one.pct, 100);
  const early = loanProgress({ ...base, status: "picked_up", now: d("2026-07-20"), inclusive: true });
  assert.equal(early.elapsedDays, 0);
});

test("ไม่ส่ง inclusive = พฤติกรรมเดิม (ผู้เรียกอื่นไม่กระทบ)", () => {
  const p = loanProgress({ startDate: d("2026-08-01"), endDate: d("2026-08-02"), returnedAt: null, status: "picked_up", now: d("2026-08-01") });
  assert.equal(p.totalDays, 1);
  assert.equal(p.elapsedDays, 0);
});
