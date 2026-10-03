import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutWeek, isMultiDay, type LaneInput } from "./calendar-lanes";

/** สัปดาห์ อา. 11 – ส. 17 ต.ค. 2026 */
const week = (from = 11): number[] => Array.from({ length: 7 }, (_, i) => new Date(2026, 9, from + i).getTime());
const ev = (key: string, date: string, endDate?: string, sortTime?: string): LaneInput => ({ key, date, endDate, sortTime });
const d = (day: number) => `2026-10-${String(day).padStart(2, "0")}T00:00:00`;

test("งานวันเดียวลงช่องของวันนั้น ไม่กลายเป็นแถบ", () => {
  const r = layoutWeek(week(), [ev("a", d(13))]);
  assert.equal(r.bars.length, 0);
  assert.equal(r.lanes, 0);
  assert.deepEqual(r.singles.map((s) => s.length), [0, 0, 1, 0, 0, 0, 0]);
});

test("endDate เท่ากับ date = งานวันเดียว", () => {
  assert.equal(isMultiDay(ev("a", d(13), d(13))), false);
  assert.equal(isMultiDay(ev("a", d(13), d(14))), true);
  assert.equal(layoutWeek(week(), [ev("a", d(13), d(13))]).bars.length, 0);
});

test("งานในสัปดาห์เดียว: แถบเดียว ปลายมนทั้งสองด้าน", () => {
  const r = layoutWeek(week(), [ev("a", d(12), d(14))]);
  assert.deepEqual(r.bars.map(({ col, span, lane, startsHere, endsHere }) => ({ col, span, lane, startsHere, endsHere })),
    [{ col: 1, span: 3, lane: 0, startsHere: true, endsHere: true }]);
  assert.equal(r.lanes, 1);
});

test("งานข้ามสัปดาห์: ตัดที่วันเสาร์ แล้วขึ้นต่อวันอาทิตย์", () => {
  const e = ev("a", d(8), d(13));
  const w1 = layoutWeek(week(4), [e]).bars[0];
  assert.deepEqual([w1.col, w1.span, w1.startsHere, w1.endsHere], [4, 3, true, false]);
  const w2 = layoutWeek(week(11), [e]).bars[0];
  assert.deepEqual([w2.col, w2.span, w2.startsHere, w2.endsHere], [0, 3, false, true]);
});

test("สองแถบที่วันทับกันอยู่คนละบรรทัด · ที่ไม่ทับใช้บรรทัดเดียวกันได้", () => {
  const r = layoutWeek(week(), [ev("a", d(11), d(13)), ev("b", d(12), d(15)), ev("c", d(14), d(16))]);
  const lane = Object.fromEntries(r.bars.map((b) => [b.event.key, b.lane]));
  assert.equal(lane.a, 0);
  assert.equal(lane.b, 1);
  assert.equal(lane.c, 0); // a จบวันที่ 13 แล้ว c เริ่ม 14 → กลับมาใช้บรรทัด 0
  assert.equal(r.lanes, 2);
});

test("แถบที่เกินจำนวนบรรทัดไม่ถูกวาด แต่นับเข้า hiddenBars ของทุกวันที่กิน", () => {
  const r = layoutWeek(week(), [ev("a", d(11), d(17)), ev("b", d(11), d(17)), ev("c", d(12), d(13))], 2);
  assert.equal(r.bars.length, 2);
  assert.deepEqual(r.hiddenBars, [0, 1, 1, 0, 0, 0, 0]);
});

test("ช่องนอกเดือน (null): แถบถูกตัดให้อยู่ในวันที่แสดง", () => {
  // สัปดาห์แรกของ ต.ค. 2026: พฤ. 1 – ส. 3 เท่านั้นที่อยู่ในเดือน
  const days = [null, null, null, null, new Date(2026, 9, 1).getTime(), new Date(2026, 9, 2).getTime(), new Date(2026, 9, 3).getTime()];
  const r = layoutWeek(days, [ev("a", "2026-09-29T00:00:00", d(2))]);
  const b = r.bars[0];
  assert.deepEqual([b.col, b.span, b.startsHere, b.endsHere], [4, 2, false, true]);
});

test("งานวันเดียวเรียงตามเวลา ที่ไม่มีเวลาอยู่ท้าย", () => {
  const r = layoutWeek(week(), [ev("late", d(13), undefined, "15:00"), ev("none", d(13)), ev("early", d(13), undefined, "09:00")]);
  assert.deepEqual(r.singles[2].map((e) => e.key), ["early", "late", "none"]);
});
