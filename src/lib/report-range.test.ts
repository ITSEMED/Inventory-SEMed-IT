import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRange } from "./report-range";

// เวลา runtime บน Vercel เป็น UTC เสมอ — 2026-08-09T20:00:00.000Z = 10 ส.ค. 2569 03:00 น. เวลาไทย
// ถ้าคำนวณด้วย local getters ตรง ๆ (ไม่ผ่าน TH_TIME_ZONE) จะยังนับเป็นวันที่ 9 ส.ค. อยู่ — เพี้ยนไป 1 วัน
const UTC_EARLY_MORNING_TH = "2026-08-09T20:00:00.000Z";

test("resolveRange: 'today' ต้องยึดวันที่ตามเวลาไทย ไม่ใช่ UTC ของ runtime", () => {
  const range = resolveRange({ period: "today" }, new Date(UTC_EARLY_MORNING_TH));
  // 03:00 น. เวลาไทยของวันที่ 10 ส.ค. → from ต้องเป็นเที่ยงคืนวันที่ 10 ส.ค. เวลาไทย = 2026-08-09T17:00:00Z
  assert.equal(range.from.toISOString(), "2026-08-09T17:00:00.000Z");
  assert.equal(range.label, "10 ส.ค. 2569");
});

test("resolveRange: 'fiscal' ต้องพลิกปีงบประมาณตามวันที่ไทย ไม่ช้าไป 7 ชม.", () => {
  // 2026-09-30T20:00:00.000Z = 1 ต.ค. 2569 03:00 น. เวลาไทย — ปีงบประมาณใหม่ต้องเริ่มแล้ว
  const range = resolveRange({ period: "fiscal" }, new Date("2026-09-30T20:00:00.000Z"));
  // from ต้องเป็นเที่ยงคืนวันที่ 1 ต.ค. 2569 เวลาไทย = 2026-09-30T17:00:00Z ของปีเดียวกัน (ไม่ใช่ปีก่อน)
  assert.equal(range.from.toISOString(), "2026-09-30T17:00:00.000Z");
});

test("resolveRange: 'custom' อ่านวันที่จาก input ตรง ๆ ไม่เจือปนเขตเวลาของ runtime", () => {
  const range = resolveRange({ period: "custom", from: "2026-07-01", to: "2026-07-31" });
  assert.equal(range.from.toISOString(), "2026-06-30T17:00:00.000Z"); // เที่ยงคืน 1 ก.ค. เวลาไทย
  assert.equal(range.to.toISOString(), "2026-07-31T16:59:59.999Z"); // 23:59:59.999 น. 31 ก.ค. เวลาไทย
  assert.equal(range.label, "1 ก.ค. 2569 – 31 ก.ค. 2569");
});
