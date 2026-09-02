import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_BUSINESS_HOURS,
  addBusinessDays,
  addBusinessHours,
  addBusinessMinutes,
  businessMinutesBetween,
  formatHhMm,
  makeBusinessHours,
  nextBusinessStart,
  parseHhMm,
  thDateKey,
} from "./business-hours";

/**
 * ทุกเคสเขียนด้วย "เวลาไทย" เพราะนั่นคือสิ่งที่ผู้ใช้เห็นบนหน้าจอ
 * (เทสต์ต้องผ่านเหมือนกันไม่ว่ารันบนเครื่องที่ตั้ง TZ อะไร — Vercel รัน UTC)
 */
const th = (y: number, m: number, d: number, hh = 0, mm = 0) =>
  new Date(Date.UTC(y, m - 1, d, hh, mm) - 7 * 60 * 60 * 1000);

/** 2026: 7 ก.ย. = จันทร์, 12 = เสาร์, 13 = อาทิตย์ */
test("ปฏิทินอ้างอิงของชุดเทสต์ตรงกับความจริง", () => {
  assert.equal(new Date(Date.UTC(2026, 8, 7)).getUTCDay(), 1); // จันทร์
  assert.equal(new Date(Date.UTC(2026, 8, 12)).getUTCDay(), 6); // เสาร์
  assert.equal(new Date(Date.UTC(2026, 8, 13)).getUTCDay(), 0); // อาทิตย์
});

// ── nextBusinessStart ──────────────────────────────────────────────────────

test("อยู่ในเวลาทำการแล้ว ไม่เลื่อน", () => {
  const at = th(2026, 9, 7, 10, 30);
  assert.equal(nextBusinessStart(at).getTime(), at.getTime());
});

test("ก่อนเปิดทำการ → เลื่อนเป็น 08:00 ของวันเดียวกัน", () => {
  assert.equal(nextBusinessStart(th(2026, 9, 7, 6, 0)).getTime(), th(2026, 9, 7, 8, 0).getTime());
});

test("หลังเลิกงาน → 08:00 วันทำงานถัดไป", () => {
  assert.equal(nextBusinessStart(th(2026, 9, 7, 20, 0)).getTime(), th(2026, 9, 8, 8, 0).getTime());
});

test("วันอาทิตย์ → ข้ามไปจันทร์", () => {
  assert.equal(nextBusinessStart(th(2026, 9, 13, 10, 0)).getTime(), th(2026, 9, 14, 8, 0).getTime());
});

test("เย็นวันเสาร์ → ข้ามอาทิตย์ไปจันทร์ (เสาร์เป็นวันทำงานของที่นี่)", () => {
  assert.equal(nextBusinessStart(th(2026, 9, 12, 18, 0)).getTime(), th(2026, 9, 14, 8, 0).getTime());
});

test("วันหยุดองค์กร → ข้ามไปวันทำงานถัดไป", () => {
  const cfg = makeBusinessHours({ holidays: ["2026-09-07", "2026-09-08"] });
  assert.equal(nextBusinessStart(th(2026, 9, 7, 9, 0), cfg).getTime(), th(2026, 9, 9, 8, 0).getTime());
});

// ── addBusinessHours: เส้นตาย SLA ──────────────────────────────────────────

test("SLA 4 ชม. ในวันเดียวกัน", () => {
  assert.equal(addBusinessHours(th(2026, 9, 7, 9, 0), 4).getTime(), th(2026, 9, 7, 13, 0).getTime());
});

test("SLA 4 ชม. แจ้ง 16:30 → ข้ามคืนไปหมดเวลา 11:30 วันถัดไป (ไม่ใช่ตี 4 คืนนี้)", () => {
  // นี่คือเคสที่ทำให้ต้องเปลี่ยนมาใช้เวลาทำการตั้งแต่แรก
  assert.equal(addBusinessHours(th(2026, 9, 7, 16, 30), 4).getTime(), th(2026, 9, 8, 11, 30).getTime());
});

test("แจ้งนอกเวลาทำการ (20:00) เริ่มจับเวลา 08:00 วันรุ่งขึ้น", () => {
  assert.equal(addBusinessHours(th(2026, 9, 7, 20, 0), 4).getTime(), th(2026, 9, 8, 12, 0).getTime());
});

test("SLA 24 ชม. = 2 วันทำการกับอีก 6 ชม. (วันละ 9 ชม.)", () => {
  // 9 ชม./วัน → 24 ชม. = 9 (จ.) + 9 (อ.) + 6 → พุธ 14:00
  assert.equal(addBusinessHours(th(2026, 9, 7, 8, 0), 24).getTime(), th(2026, 9, 9, 14, 0).getTime());
});

test("เส้นตายข้ามวันอาทิตย์", () => {
  // เสาร์ 15:00 + 4 ชม. → เหลือ 2 ชม. ของเสาร์ แล้วต่อ 2 ชม. เช้าจันทร์
  assert.equal(addBusinessHours(th(2026, 9, 12, 15, 0), 4).getTime(), th(2026, 9, 14, 10, 0).getTime());
});

test("เส้นตายข้ามวันหยุดองค์กร", () => {
  const cfg = makeBusinessHours({ holidays: ["2026-09-08"] });
  assert.equal(addBusinessHours(th(2026, 9, 7, 15, 0), 4, cfg).getTime(), th(2026, 9, 9, 10, 0).getTime());
});

test("SLA 0 ชม. → เส้นตายคือจุดเริ่มนับ (ไม่ใช่เวลาที่แจ้ง)", () => {
  assert.equal(addBusinessMinutes(th(2026, 9, 13, 10, 0), 0).getTime(), th(2026, 9, 14, 8, 0).getTime());
});

// ── addBusinessDays: KPI M1 ────────────────────────────────────────────────

test("1 วันทำการจากเช้าวันจันทร์ = สิ้นวันจันทร์ (17:00)", () => {
  assert.equal(addBusinessDays(th(2026, 9, 7, 8, 0), 1).getTime(), th(2026, 9, 7, 17, 0).getTime());
});

test("1 วันทำการจากบ่ายวันศุกร์ = บ่ายวันเสาร์", () => {
  assert.equal(addBusinessDays(th(2026, 9, 11, 14, 0), 1).getTime(), th(2026, 9, 12, 14, 0).getTime());
});

test("1 วันทำการจากบ่ายวันเสาร์ = ข้ามอาทิตย์ไปบ่ายวันจันทร์", () => {
  assert.equal(addBusinessDays(th(2026, 9, 12, 14, 0), 1).getTime(), th(2026, 9, 14, 14, 0).getTime());
});

// ── businessMinutesBetween ─────────────────────────────────────────────────

test("นับเฉพาะเวลาทำการภายในวันเดียว", () => {
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 9, 0), th(2026, 9, 7, 12, 0)), 180);
});

test("ตัดช่วงกลางคืนออก", () => {
  // จ. 16:00 → อ. 09:00 = 1 ชม. (จ.) + 1 ชม. (อ.) = 120 นาที
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 16, 0), th(2026, 9, 8, 9, 0)), 120);
});

test("ตัดวันอาทิตย์ออกทั้งวัน", () => {
  // เสาร์ 16:00 → จันทร์ 09:00 = 1 + 1 = 120 นาที (อาทิตย์ไม่นับเลย)
  assert.equal(businessMinutesBetween(th(2026, 9, 12, 16, 0), th(2026, 9, 14, 9, 0)), 120);
});

test("ทั้งช่วงอยู่นอกเวลาทำการ → 0", () => {
  assert.equal(businessMinutesBetween(th(2026, 9, 13, 1, 0), th(2026, 9, 13, 23, 0)), 0);
});

test("เวลาสิ้นสุดก่อนเวลาเริ่ม → 0 ไม่ติดลบ", () => {
  assert.equal(businessMinutesBetween(th(2026, 9, 8, 9, 0), th(2026, 9, 7, 9, 0)), 0);
});

test("ข้ามหลายสัปดาห์ นับวันทำงานครบ", () => {
  // จ. 7 ก.ย. 08:00 → จ. 14 ก.ย. 08:00 = วันทำงาน 6 วัน (จ-ส) × 540 นาที
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 8, 0), th(2026, 9, 14, 8, 0)), 6 * 540);
});

test("วันหยุดองค์กรถูกหักออกจากผลรวม", () => {
  const cfg = makeBusinessHours({ holidays: ["2026-09-09"] });
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 8, 0), th(2026, 9, 14, 8, 0), cfg), 5 * 540);
});

// ── ตั้งค่าผิดพลาด / fallback ──────────────────────────────────────────────

test("ไม่มีวันทำงานเลย → addBusinessMinutes กลับไปนับ 24 ชม. แทนที่จะค้าง", () => {
  const cfg = makeBusinessHours({ workdays: [] });
  // workdays ว่างถูกแทนด้วยค่าเริ่มต้น จึงต้องบังคับผ่าน object ตรง ๆ เพื่อทดสอบทางนี้
  const broken = { ...cfg, workdays: [] as number[] };
  const start = th(2026, 9, 7, 9, 0);
  assert.equal(addBusinessMinutes(start, 60, broken).getTime(), start.getTime() + 3600_000);
  assert.equal(businessMinutesBetween(start, th(2026, 9, 8, 9, 0), broken), 0);
});

test("เวลาปิดก่อนเวลาเปิด → ถือว่าตั้งค่าพัง ไม่วนไม่จบ", () => {
  const broken = { ...DEFAULT_BUSINESS_HOURS, startMinute: 1020, endMinute: 480 };
  const start = th(2026, 9, 7, 9, 0);
  assert.equal(addBusinessMinutes(start, 60, broken).getTime(), start.getTime() + 3600_000);
});

// ── helper เล็ก ๆ ──────────────────────────────────────────────────────────

test("parseHhMm / formatHhMm", () => {
  assert.equal(parseHhMm("08:00"), 480);
  assert.equal(parseHhMm("8:05"), 485);
  assert.equal(parseHhMm("17:00"), 1020);
  assert.equal(parseHhMm("24:00"), null);
  assert.equal(parseHhMm("aa:bb"), null);
  assert.equal(parseHhMm(null), null);
  assert.equal(formatHhMm(480), "08:00");
  assert.equal(formatHhMm(1020), "17:00");
});

test("thDateKey ให้วันที่ตามปฏิทินไทย ไม่ใช่ UTC", () => {
  // 23:30 UTC ของวันที่ 6 = 06:30 เวลาไทยของวันที่ 7
  assert.equal(thDateKey(new Date(Date.UTC(2026, 8, 6, 23, 30))), "2026-09-07");
});
