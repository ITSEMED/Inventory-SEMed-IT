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
  minutesPerDay,
  nextBusinessStart,
  parseHhMm,
  thDateKey,
  expandServiceLeaves,
  toBusinessHoursDto,
  withStreamLeave,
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

// ── ช่วงพัก (เช่น พักเที่ยง 12:00-13:00) — เพิ่ม 2569-09-18 ─────────────────

const withLunch = makeBusinessHours({ breakStartMinute: 12 * 60, breakEndMinute: 13 * 60 });

test("minutesPerDay หักช่วงพักออก", () => {
  // 08:00-17:00 = 9 ชม. หักพัก 1 ชม. = 8 ชม. = 480 นาที
  assert.equal(minutesPerDay(withLunch), 480);
});

test("ไม่ตั้งช่วงพัก → minutesPerDay เท่าเดิม (backward-compat)", () => {
  assert.equal(minutesPerDay(DEFAULT_BUSINESS_HOURS), 540);
});

test("nextBusinessStart: แจ้งตอนเที่ยง (ในช่วงพัก) → เลื่อนไปตอนเลิกพักของวันเดียวกัน", () => {
  assert.equal(
    nextBusinessStart(th(2026, 9, 7, 12, 30), withLunch).getTime(),
    th(2026, 9, 7, 13, 0).getTime()
  );
});

test("nextBusinessStart: เที่ยงตรงเป๊ะก็ถือว่าอยู่ในช่วงพัก", () => {
  assert.equal(nextBusinessStart(th(2026, 9, 7, 12, 0), withLunch).getTime(), th(2026, 9, 7, 13, 0).getTime());
});

test("businessMinutesBetween: ช่วงคาบเกี่ยวพักเที่ยงถูกหักออก", () => {
  // 09:00-14:00 = 5 ชม. เต็ม หักพัก 12:00-13:00 = 4 ชม. = 240 นาที
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 9, 0), th(2026, 9, 7, 14, 0), withLunch), 240);
});

test("businessMinutesBetween: ช่วงที่อยู่ในพักล้วน ๆ → 0", () => {
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 12, 10), th(2026, 9, 7, 12, 50), withLunch), 0);
});

test("addBusinessHours: SLA 4 ชม. เริ่ม 10:00 คาบเกี่ยวพักเที่ยง → หมดเวลา 15:00 ไม่ใช่ 14:00", () => {
  // 10:00-12:00 (2 ชม.) + [ข้ามพัก] + 13:00-15:00 (2 ชม.) = ครบ 4 ชม. ทำการจริง
  assert.equal(addBusinessHours(th(2026, 9, 7, 10, 0), 4, withLunch).getTime(), th(2026, 9, 7, 15, 0).getTime());
});

test("addBusinessHours: เริ่มก่อนพัก จบพอดีตอนเริ่มพัก", () => {
  assert.equal(addBusinessHours(th(2026, 9, 7, 10, 0), 2, withLunch).getTime(), th(2026, 9, 7, 12, 0).getTime());
});

test("addBusinessHours: SLA เกิน 1 วันทำการ (8 ชม.) ข้ามคืนไป ยังหักพักของวันถัดไปด้วย", () => {
  // เริ่ม 10:00 จันทร์ เหลือวันนี้ 10:00-12:00(2) + 13:00-17:00(4) = 6 ชม. เหลืออีก 4 ชม.
  // อังคาร 08:00-12:00 = 4 ชม.พอดี → หมดเขต 12:00 อังคาร
  assert.equal(addBusinessHours(th(2026, 9, 7, 10, 0), 10, withLunch).getTime(), th(2026, 9, 8, 12, 0).getTime());
});

test("addBusinessMinutes: 0 นาทีตอนอยู่ในพัก → เลื่อนไปจุดเริ่มถัดไป (หลังพัก) เหมือน nextBusinessStart", () => {
  assert.equal(addBusinessMinutes(th(2026, 9, 7, 12, 15), 0, withLunch).getTime(), th(2026, 9, 7, 13, 0).getTime());
});

test("ตั้งช่วงพักนอกเวลาทำการ (เช่น 07:00-07:30 ก่อนเปิด) → ถือว่าใช้การไม่ได้ ไม่มีผลอะไร", () => {
  const bad = makeBusinessHours({ breakStartMinute: 7 * 60, breakEndMinute: 7 * 60 + 30 });
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 9, 0), th(2026, 9, 7, 12, 0), bad), 180);
});

test("ตั้งช่วงพักผิด (เริ่ม >= จบ) → เพิกเฉย ไม่ throw", () => {
  const bad = makeBusinessHours({ breakStartMinute: 13 * 60, breakEndMinute: 12 * 60 });
  assert.equal(businessMinutesBetween(th(2026, 9, 7, 9, 0), th(2026, 9, 7, 14, 0), bad), 300);
});

// ── วันลาของผู้ให้บริการ (ต่อช่องรับงาน) ─────────────────────────────────────
// ค่าจริงของ SEMed: 09:00–17:00 พัก 12:00–13:00 = 420 นาที/วัน · ช่อง 1 = IT, ช่อง 2 = ช่องอื่น
const realHours = { startMinute: 9 * 60, endMinute: 17 * 60, breakStartMinute: 12 * 60, breakEndMinute: 13 * 60 };
const leaveCfg = (part: "full" | "am" | "pm", date = "2026-09-08") =>
  makeBusinessHours({ ...realHours, leaveDays: [{ streamCode: "it_support", date, part }] });

test("วันลา: config กลางไม่เปลี่ยน — ต้องเลือกช่องด้วย withStreamLeave", () => {
  const cfg = leaveCfg("full");
  // อังคาร 8 ก.ย. ลาทั้งวัน แต่ config กลาง (ช่องอื่น) ยังนับเต็มวัน
  assert.equal(businessMinutesBetween(th(2026, 9, 8, 9), th(2026, 9, 8, 17), cfg), 420);
  assert.equal(withStreamLeave(cfg, "his"), cfg);
  assert.equal(withStreamLeave(cfg, null), cfg);
  assert.equal(businessMinutesBetween(th(2026, 9, 8, 9), th(2026, 9, 8, 17), withStreamLeave(cfg, "it_support")), 0);
});

test("วันลาเต็มวัน: คำร้องที่แจ้งวันลาเริ่มนับวันทำงานถัดไป", () => {
  const it = withStreamLeave(leaveCfg("full"), "it_support");
  assert.equal(nextBusinessStart(th(2026, 9, 8, 10), it).getTime(), th(2026, 9, 9, 9).getTime());
  // แจ้งจันทร์ 16:00 SLA 120 นาที → จันทร์ 60 นาที + อังคารลา + พุธ 09:00–10:00
  assert.equal(addBusinessMinutes(th(2026, 9, 7, 16), 120, it).getTime(), th(2026, 9, 9, 10).getTime());
  // จำผลไว้ต่อ config กลาง — เรียกซ้ำในลูปได้ตัวเดิม
  const base = leaveCfg("full");
  assert.equal(withStreamLeave(base, "it_support"), withStreamLeave(base, "it_support"));
});

test("ลาครึ่งเช้า: นาฬิกาเริ่มเดินหลังพักเที่ยง", () => {
  const it = withStreamLeave(leaveCfg("am"), "it_support");
  assert.equal(nextBusinessStart(th(2026, 9, 8, 9, 30), it).getTime(), th(2026, 9, 8, 13).getTime());
  assert.equal(businessMinutesBetween(th(2026, 9, 8, 9), th(2026, 9, 8, 17), it), 240);
  assert.equal(addBusinessMinutes(th(2026, 9, 8, 8), 60, it).getTime(), th(2026, 9, 8, 14).getTime());
});

test("ลาครึ่งบ่าย: นาฬิกาหยุดตั้งแต่พักเที่ยงถึงเช้าวันถัดไป", () => {
  const it = withStreamLeave(leaveCfg("pm"), "it_support");
  assert.equal(businessMinutesBetween(th(2026, 9, 8, 9), th(2026, 9, 8, 17), it), 180);
  assert.equal(nextBusinessStart(th(2026, 9, 8, 14), it).getTime(), th(2026, 9, 9, 9).getTime());
  // 11:00 + 120 นาที → 11:00–12:00 (60) แล้วต่อพุธ 09:00–10:00
  assert.equal(addBusinessMinutes(th(2026, 9, 8, 11), 120, it).getTime(), th(2026, 9, 9, 10).getTime());
});

test("ลาครึ่งวันโดยไม่มีช่วงพัก: แบ่งที่กึ่งกลางเวลาทำการ", () => {
  const cfg = makeBusinessHours({ leaveDays: [{ streamCode: "it_support", date: "2026-09-08", part: "am" }] }); // 08:00–17:00
  assert.equal(nextBusinessStart(th(2026, 9, 8, 8), withStreamLeave(cfg, "it_support")).getTime(), th(2026, 9, 8, 12, 30).getTime());
});

test("ลาครึ่งเช้า + ครึ่งบ่ายวันเดียวกัน = ลาทั้งวัน", () => {
  const cfg = makeBusinessHours({ ...realHours, leaveDays: [
    { streamCode: "it_support", date: "2026-09-08", part: "am" }, { streamCode: "it_support", date: "2026-09-08", part: "pm" },
  ] });
  assert.equal(businessMinutesBetween(th(2026, 9, 8, 9), th(2026, 9, 8, 17), withStreamLeave(cfg, "it_support")), 0);
});

test("expandServiceLeaves: แตกช่วงเป็นรายวัน และช่วงหลายวันถือเป็นเต็มวันเสมอ", () => {
  assert.deepEqual(expandServiceLeaves([{ streamCode: "it_support", startDate: "2026-11-12", endDate: "2026-11-13", part: "am" }]), [
    { streamCode: "it_support", date: "2026-11-12", part: "full" }, { streamCode: "it_support", date: "2026-11-13", part: "full" },
  ]);
  assert.deepEqual(expandServiceLeaves([{ streamCode: "it_support", startDate: "2026-11-12", endDate: "2026-11-12", part: "pm" }]), [
    { streamCode: "it_support", date: "2026-11-12", part: "pm" },
  ]);
  assert.deepEqual(expandServiceLeaves([{ streamCode: "it_support", startDate: "2026-11-13", endDate: "2026-11-12", part: "full" }]), []);
});

test("DTO ส่งวันลาข้าม server→client ได้ครบ", () => {
  const cfg = leaveCfg("pm");
  const dto = toBusinessHoursDto(cfg);
  assert.deepEqual(dto.leaveDays, [{ streamCode: "it_support", date: "2026-09-08", part: "pm" }]);
  const back = withStreamLeave(makeBusinessHours({ ...dto }), "it_support");
  assert.equal(businessMinutesBetween(th(2026, 9, 8, 9), th(2026, 9, 8, 17), back), 180);
});
