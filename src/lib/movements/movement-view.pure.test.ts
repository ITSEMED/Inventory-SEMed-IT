import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chartBuckets, groupBatches, kindOf, resolveMoveRange, shiftDay, type MoveSource } from "./movement-view.pure";

describe("kindOf", () => {
  it("จัดกลุ่มรายการของอุปกรณ์และของคลังตามทิศที่ของเดิน", () => {
    assert.equal(kindOf("a", "assign"), "out");
    assert.equal(kindOf("s", "issue"), "out");
    assert.equal(kindOf("a", "return"), "back");
    assert.equal(kindOf("s", "receive"), "in");
    assert.equal(kindOf("a", "transfer"), "move");
    assert.equal(kindOf("a", "lost"), "oth");
    assert.equal(kindOf("s", "issue_cancelled"), "oth");
  });
  it("ชนิดที่ไม่รู้จักตกไปกลุ่มอื่น ๆ ไม่หายจากหน้า", () => {
    assert.equal(kindOf("s", "something_new"), "oth");
  });
});

describe("resolveMoveRange", () => {
  // 8 ต.ค. 2026 เวลา 02:00 น. เวลาไทย = 7 ต.ค. 19:00 UTC — "วันนี้" ต้องเป็นวันที่ 8
  const now = new Date("2026-10-07T19:00:00.000Z");
  it("ค่าเริ่มต้นคือ 90 วันล่าสุด นับรวมวันนี้ตามเวลาไทย", () => {
    const r = resolveMoveRange({}, now);
    assert.equal(r.key, "d90");
    assert.equal(r.toDay, "2026-10-08");
    assert.equal(r.fromDay, "2026-07-11");
    assert.equal(r.from.toISOString(), "2026-07-10T17:00:00.000Z");
    assert.equal(r.to.toISOString(), "2026-10-08T16:59:59.999Z");
  });
  it("7 วัน = วันนี้กับ 6 วันก่อนหน้า", () => {
    const r = resolveMoveRange({ range: "d7" }, now);
    assert.deepEqual([r.fromDay, r.toDay], ["2026-10-02", "2026-10-08"]);
  });
  it("ปีนี้เริ่ม 1 ม.ค. ของปีตามเวลาไทย", () => {
    assert.equal(resolveMoveRange({ range: "year" }, new Date("2026-12-31T18:00:00.000Z")).fromDay, "2027-01-01");
  });
  it("ช่วงกำหนดเองที่กรอกกลับด้านถูกสลับ", () => {
    const r = resolveMoveRange({ range: "custom", from: "2026-09-30", to: "2026-09-01" }, now);
    assert.deepEqual([r.key, r.fromDay, r.toDay], ["custom", "2026-09-01", "2026-09-30"]);
  });
  it("ค่าที่ไม่รู้จักหรือช่วงกำหนดเองที่กรอกไม่ครบ ตกไปที่ค่าเริ่มต้น", () => {
    assert.equal(resolveMoveRange({ range: "all" }, now).key, "d90");
    assert.equal(resolveMoveRange({ range: "custom", from: "2026-09-01" }, now).key, "d90");
    assert.equal(resolveMoveRange({ range: "custom", from: "x", to: "2026-09-01" }, now).key, "d90");
  });
});

describe("groupBatches", () => {
  const row = (id: number, day: string, type: string, who = "a@x", src: MoveSource = "a") => ({ id, day, type, who, src });
  it("แถวติดกันที่วัน ชนิด และคนทำเดียวกันครบจำนวนขั้นต่ำ รวมเป็นชุดเดียว", () => {
    const rows = [row(1, "d1", "assign"), ...[2, 3, 4].map((i) => row(i, "d1", "return")), row(5, "d1", "assign")];
    const units = groupBatches(rows, 3);
    assert.equal(units.length, 3);
    assert.deepEqual(units[1].batch?.map((r) => r.id), [2, 3, 4]);
    assert.equal(units[0].row?.id, 1);
    assert.equal(units[2].row?.id, 5);
  });
  it("ไม่ถึงขั้นต่ำคงเป็นแถวเดี่ยว และลำดับไม่เปลี่ยน", () => {
    const rows = [row(1, "d1", "return"), row(2, "d1", "return"), row(3, "d2", "return")];
    assert.deepEqual(groupBatches(rows, 3).map((u) => u.row?.id), [1, 2, 3]);
  });
  it("คนทำ วัน หรือแหล่งต่างกัน ตัดชุด", () => {
    const rows = [row(1, "d1", "return"), row(2, "d1", "return", "b@x"), row(3, "d2", "return", "b@x"), row(4, "d2", "return", "b@x", "s")];
    assert.equal(groupBatches(rows, 2).every((u) => u.row), true);
  });
  it("รายการว่างคืนรายการว่าง", () => {
    assert.deepEqual(groupBatches([]), []);
  });
});

describe("chartBuckets", () => {
  it("จำนวนวันไม่เกินจำนวนแท่ง = แท่งละวัน", () => {
    assert.deepEqual(chartBuckets("2026-09-29", "2026-10-02", 10), [["2026-09-29"], ["2026-09-30"], ["2026-10-01"], ["2026-10-02"]]);
  });
  it("เกินจำนวนแท่ง = แท่งละ 7 วัน แท่งสุดท้ายสั้นได้", () => {
    const b = chartBuckets("2026-09-01", "2026-09-16", 10);
    assert.deepEqual(b.map((x) => x.length), [7, 7, 2]);
    assert.equal(b[2][1], "2026-09-16");
  });
  it("shiftDay ข้ามเดือนและปี", () => {
    assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
    assert.equal(shiftDay("2026-03-01", -1), "2026-02-28");
  });
});
