import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRaidShareQuery, parseRaidShareQuery, type RaidShareState } from "./raid-share";

const toParams = (q: string) => Object.fromEntries(new URLSearchParams(q));

test("ลิงก์ชุดที่จัดไว้: สร้างแล้วอ่านกลับได้ค่าเดิมครบทุกช่อง", () => {
  const s: RaidShareState = {
    bayCount: 8,
    sizes: [16, 16, 16, 16, 16, 4, null, null],
    level: "shr2",
    fsKey: "btrfs",
    spares: 1,
    needTb: 40.5,
    prices: { 16: 12900, 4: 3200 },
  };
  assert.deepEqual(parseRaidShareQuery(toParams(buildRaidShareQuery(s))), s);
});

test("ลิงก์ชุดที่จัดไว้: ค่าที่ไม่มีไม่ถูกใส่ในลิงก์ และอ่านกลับเป็นไม่ระบุ", () => {
  const q = buildRaidShareQuery({ bayCount: 2, sizes: [8, 8], level: "raid1", fsKey: "none", spares: 0, needTb: null, prices: {} });
  assert.equal(q, "b=2&d=8.8&l=raid1&fs=none");
  const back = parseRaidShareQuery(toParams(q));
  assert.equal(back.spares, undefined);
  assert.equal(back.needTb, undefined);
  assert.equal(back.prices, undefined);
});

test("ลิงก์จากหน้าคำนวณ Backup มีแค่พื้นที่ที่ต้องการ", () => {
  assert.deepEqual(parseRaidShareQuery({ need: "37.42" }), { needTb: 37.42 });
});

test("ค่าที่เกินช่วงหรืออ่านไม่ออกถูกทิ้งทีละช่อง ไม่ทำให้ช่องอื่นเสีย", () => {
  const back = parseRaidShareQuery({ b: "7", d: "16.16", l: "raid9", fs: "btrfs", sp: "5", need: "-3", p: "16-abc.5-100.8-4500" });
  assert.deepEqual(back, { fsKey: "btrfs", prices: { 8: 4500 } });
});

test("ขนาดดิสก์ที่ไม่มีในรายการกลายเป็นช่องว่าง และรายการสั้นกว่าจำนวนช่องเติมช่องว่างให้ครบ", () => {
  assert.deepEqual(parseRaidShareQuery({ b: "4", d: "16.7.x" }).sizes, [16, null, null, null]);
});

test("ค่าที่ส่งซ้ำหลายตัว (array) ถูกเมิน", () => {
  assert.deepEqual(parseRaidShareQuery({ need: ["1", "2"] }), {});
});
