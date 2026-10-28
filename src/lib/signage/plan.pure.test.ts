import { test } from "node:test";
import assert from "node:assert/strict";
import { cellItems, dayState, monthWeeks, playsOn, rulesOnDay, weekBars, weekRuleRows, type PlanMedia } from "./plan.pure";

const land = { id: 1, siteId: 10, orientation: "land" as const };
const port = { id: 2, siteId: 10, orientation: "port_right" as const };
const base: PlanMedia = {
  id: 0, kind: "file", hasLand: true, hasPort: true, startsOn: "2026-10-26", endsOn: "2026-11-08",
  targetMode: "all", siteIds: [], screenIds: [], sortOrder: 0, schedule: null,
};

test("rulesOnDay: กฎรายวันในสัปดาห์และกฎเฉพาะวันที่", () => {
  const s = [{ days: [1, 3], from: "09:00", to: "12:00" }, { date: "2026-10-31", from: "10:00", to: "16:00" }];
  assert.equal(rulesOnDay(s, "2026-10-26").length, 1); // จันทร์
  assert.equal(rulesOnDay(s, "2026-10-27").length, 0); // อังคาร
  assert.equal(rulesOnDay(s, "2026-10-31")[0].from, "10:00"); // เสาร์ เฉพาะวัน
  assert.deepEqual(rulesOnDay(null, "2026-10-26"), []);
});

test("playsOn: ช่วงวัน · แนวภาพ · สื่อตั้งเวลาขึ้นเฉพาะวันที่มีกฎ", () => {
  assert.ok(playsOn({ ...base, id: 1 }, land, "2026-10-26"));
  assert.ok(!playsOn({ ...base, id: 1 }, land, "2026-11-09"));
  assert.ok(!playsOn({ ...base, id: 1, hasPort: false }, port, "2026-10-26"));
  const timed = { ...base, id: 2, schedule: [{ days: [1], from: "09:00", to: "12:00" }] };
  assert.ok(playsOn(timed, land, "2026-10-26"));
  assert.ok(!playsOn(timed, land, "2026-10-27"));
});

test("cellItems: สื่อตั้งเวลาเรียงตามเวลาเริ่มก่อน · สื่อทั่วไปเขียน ทั้งวัน/เวลาที่เหลือ", () => {
  const g = { ...base, id: 1 };
  const t1 = { ...base, id: 2, schedule: [{ days: [1], from: "13:00", to: "17:00" }] };
  const t2 = { ...base, id: 3, schedule: [{ days: [1], from: "14:00", to: "15:00" }, { days: [1], from: "09:00", to: "12:00" }] };
  assert.deepEqual(cellItems([g, t1, t2], land, "2026-10-26"), [
    { id: 3, timed: true, label: "09:00–12:00, 14:00–15:00" },
    { id: 2, timed: true, label: "13:00–17:00" },
    { id: 1, timed: false, label: "เวลาที่เหลือ" },
  ]);
  assert.deepEqual(cellItems([g, t1], land, "2026-10-27"), [{ id: 1, timed: false, label: "ทั้งวัน" }]);
});

test("dayState: วันหยุดองค์กรก่อน แล้วค่อยดูวันเปิดของสาขา", () => {
  const h = { open: "09:00", close: "18:00", days: [1, 2, 3, 4, 5] };
  assert.equal(dayState(h, "2026-10-26", new Set()), "open");
  assert.equal(dayState(h, "2026-10-31", new Set()), "closed");
  assert.equal(dayState(h, "2026-10-26", new Set(["2026-10-26"])), "holiday");
});

test("monthWeeks: เริ่มวันจันทร์ ครอบวันที่ 1 ถึงวันสุดท้าย", () => {
  const oct = monthWeeks(2026, 9);
  assert.equal(oct[0][0], "2026-09-28");
  assert.equal(oct.at(-1)![6], "2026-11-01");
  assert.equal(oct.length, 5);
  assert.equal(monthWeeks(2026, 1).length, 5); // ก.พ. 2026 เริ่มวันอาทิตย์
});

test("weekBars: ตัดขอบเมื่อช่วงล้นสัปดาห์ · ไม่มีวันจบยาวถึงขอบขวา", () => {
  const wk = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"];
  assert.deepEqual(weekBars([{ id: 1, startsOn: "2026-10-28", endsOn: "2026-10-29" }], wk), [{ id: 1, a: 2, b: 3, cutLeft: false, cutRight: false }]);
  assert.deepEqual(weekBars([{ id: 2, startsOn: "2026-10-01", endsOn: null }], wk), [{ id: 2, a: 0, b: 6, cutLeft: true, cutRight: true }]);
  assert.deepEqual(weekBars([{ id: 3, startsOn: "2026-11-02", endsOn: null }], wk), []);
});

test("weekRuleRows: จ.→อา. · กฎเฉพาะวันที่ไม่อยู่ในแถวสัปดาห์", () => {
  const rows = weekRuleRows([{ days: [1, 2], from: "13:00", to: "17:00" }, { days: [1], from: "09:00", to: "10:00" }, { date: "2026-10-31", from: "10:00", to: "11:00" }]);
  assert.deepEqual(rows.map((r) => r.day), [1, 2, 3, 4, 5, 6, 0]);
  assert.equal(rows[0].times, "09:00–10:00, 13:00–17:00");
  assert.equal(rows[5].times, null);
});
