import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeSatisfaction, filterItems, parseFilter, parsePeriod, type ClosedItem } from "./satisfaction.pure";

let n = 0;
const it = (channelKey: string, closedAt: string, rating: number | null, ratedAt: string | null = rating ? closedAt : null): ClosedItem => ({
  kind: "request", id: ++n, requestNo: `RQ-${n}`, topic: "t", channelKey, channelLabel: channelKey.toUpperCase(),
  closedAt, rating, comment: null, ratedAt,
});
const mk = (iso: string) => iso.slice(0, 7);

test("summarizeSatisfaction: ไม่มีงานที่ปิด → อัตราตอบกลับและค่าเฉลี่ยเป็น null ไม่ใช่ 0", () => {
  const s = summarizeSatisfaction([], mk);
  assert.equal(s.closed, 0);
  assert.equal(s.responseRate, null);
  assert.equal(s.average, null);
  assert.deepEqual(s.months, []);
});

test("summarizeSatisfaction: ตัวหารคืองานที่ปิด ใบที่ไม่ได้คะแนนไม่นับเป็นคะแนนต่ำ", () => {
  const s = summarizeSatisfaction([
    it("it_support", "2026-10-02T03:00:00Z", 5),
    it("it_support", "2026-10-03T03:00:00Z", null),
    it("his", "2026-11-01T03:00:00Z", 2),
    it("his", "2026-11-02T03:00:00Z", null),
  ], mk, ["it_support", "his"]);
  assert.equal(s.closed, 4);
  assert.equal(s.rated, 2);
  assert.equal(s.responseRate, 0.5);
  assert.equal(s.average, 3.5);
  assert.equal(s.low, 1);
  assert.deepEqual(s.distribution, [0, 0, 1, 0, 0, 1]);
  assert.deepEqual(s.channels.map((c) => [c.key, c.closed, c.rated, c.average]), [["it_support", 2, 1, 5], ["his", 2, 1, 2]]);
  assert.deepEqual(s.months, [{ key: "2026-10", closed: 2, rated: 1 }, { key: "2026-11", closed: 2, rated: 1 }]);
});

test("summarizeSatisfaction: ช่องที่ยังไม่มีคะแนน → average null · คะแนนเพี้ยน (0, 6, 2.5) ไม่ถูกนับ", () => {
  const s = summarizeSatisfaction([it("crm", "2026-10-02T03:00:00Z", 0), it("crm", "2026-10-02T03:00:00Z", 6), it("crm", "2026-10-02T03:00:00Z", 2.5)], mk);
  assert.equal(s.rated, 0);
  assert.equal(s.channels[0].average, null);
  assert.equal(s.responseRate, 0);
});

test("filterItems: แยกได้คะแนน / ยังไม่ได้คะแนน / คะแนนต่ำ และเรียงล่าสุดก่อน", () => {
  const items = [
    it("it_support", "2026-10-01T03:00:00Z", 5, "2026-10-05T03:00:00Z"),
    it("it_support", "2026-10-02T03:00:00Z", 3, "2026-10-09T03:00:00Z"),
    it("it_support", "2026-10-03T03:00:00Z", null),
    it("it_support", "2026-10-04T03:00:00Z", null),
  ];
  assert.deepEqual(filterItems(items, "rated").map((x) => x.rating), [3, 5]);
  assert.deepEqual(filterItems(items, "low").map((x) => x.rating), [3]);
  assert.deepEqual(filterItems(items, "unrated").map((x) => x.closedAt.slice(0, 10)), ["2026-10-04", "2026-10-03"]);
});

test("parseFilter / parsePeriod: ค่าแปลกใน URL ตกเป็นค่าเริ่มต้น", () => {
  assert.equal(parseFilter("x"), "rated");
  assert.equal(parseFilter("low"), "low");
  assert.equal(parsePeriod("7").key, "90");
  assert.equal(parsePeriod("365").days, 365);
});
