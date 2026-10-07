import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bulletScale, compareStock, countLevels, inventoryValue, matchesStockFilter, stockLevel, stockTarget } from "./stock-view.pure";
import { suggestedOrderQty } from "../stock-reorder";

const item = (name: string, onHand: number, reorderLevel: number, unitPrice: number | null = null, location: string | null = null) => ({ name, onHand, reorderLevel, unitPrice, location });

describe("stockLevel", () => {
  it("หมดเมื่อไม่เหลือ ถึงจุดสั่งซื้อเมื่อเหลือไม่เกินจุด และมีของเมื่อเกินจุด", () => {
    assert.equal(stockLevel(0, 5), "out");
    assert.equal(stockLevel(-1, 0), "out");
    assert.equal(stockLevel(5, 5), "low");
    assert.equal(stockLevel(6, 5), "ok");
  });
  it("ยังไม่ตั้งจุดสั่งซื้อ = มีของตราบใดที่ยังเหลือ", () => {
    assert.equal(stockLevel(1, 0), "ok");
  });
});

describe("stockTarget / bulletScale", () => {
  it("เป้าตรงกับสูตรควรสั่ง: สั่งตามที่แนะนำแล้วคงเหลือถึงเป้าพอดี", () => {
    for (const [on, re] of [[0, 1], [1, 1], [3, 5], [8, 5]] as const) {
      const after = on + suggestedOrderQty(on, re, 0);
      assert.equal(Math.max(after, on), Math.max(stockTarget(re), on));
    }
  });
  it("สเกลคือเป้า ขีดจุดสั่งซื้ออยู่กึ่งกลาง", () => {
    assert.deepEqual(bulletScale(8, 5), { scale: 10, fillPct: 80, markPct: 50 });
  });
  it("คงเหลือมากกว่าเป้า สเกลยืดตามคงเหลือ แท่งไม่ล้น", () => {
    const b = bulletScale(30, 5);
    assert.equal(b.scale, 30);
    assert.equal(b.fillPct, 100);
    assert.ok(b.markPct! < 20);
  });
  it("ยังไม่ตั้งจุดสั่งซื้อ ไม่มีขีด และของหมดไม่หารด้วยศูนย์", () => {
    assert.deepEqual(bulletScale(0, 0), { scale: 1, fillPct: 0, markPct: null });
    assert.equal(bulletScale(16, 0).markPct, null);
  });
});

describe("matchesStockFilter / countLevels", () => {
  const rows = [item("ก", 0, 1), item("ข", 0, 0), item("ค", 1, 1), item("ง", 8, 5), item("จ", 16, 0)];
  it("มุมมองเริ่มต้น (มีของ) ไม่รวมของหมด — ADR 0017", () => {
    assert.deepEqual(rows.filter((r) => matchesStockFilter(r, "instock")).map((r) => r.name), ["ค", "ง", "จ"]);
  });
  it("กรองตามระดับ และกรองรายการที่ยังไม่ตั้งจุดสั่งซื้อ", () => {
    assert.deepEqual(rows.filter((r) => matchesStockFilter(r, "out")).map((r) => r.name), ["ก", "ข"]);
    assert.deepEqual(rows.filter((r) => matchesStockFilter(r, "low")).map((r) => r.name), ["ค"]);
    assert.deepEqual(rows.filter((r) => matchesStockFilter(r, "noreorder")).map((r) => r.name), ["ข", "จ"]);
    assert.equal(rows.filter((r) => matchesStockFilter(r, "all")).length, 5);
  });
  it("ผลรวมของสามระดับเท่ากับจำนวนรายการ", () => {
    const c = countLevels(rows);
    assert.deepEqual(c, { ok: 2, low: 1, out: 2, noReorder: 2 });
    assert.equal(c.ok + c.low + c.out, rows.length);
  });
});

describe("compareStock", () => {
  const rows = [item("ข", 8, 5, 235, "ห้องไอที"), item("ก", 0, 1, 590, "ตู้ IT"), item("ค", 1, 1, 80, null), item("ง", 1, 1, 1250, "ห้องไอที")];
  const order = (s: Parameters<typeof compareStock>[0]) => [...rows].sort(compareStock(s)).map((r) => r.name);
  it("ต้องเติมก่อน: หมด → ถึงจุดสั่งซื้อ → มีของ แล้วเรียงตามชื่อ", () => assert.deepEqual(order("need"), ["ก", "ค", "ง", "ข"]));
  it("คงเหลือน้อยก่อน", () => assert.deepEqual(order("qty"), ["ก", "ค", "ง", "ข"]));
  it("มูลค่ามากก่อน (คงเหลือ × ราคา)", () => assert.deepEqual(order("value"), ["ข", "ง", "ค", "ก"]));
  it("ตามที่เก็บ ที่เก็บว่างอยู่ท้าย", () => assert.deepEqual(order("location"), ["ก", "ข", "ง", "ค"]));
  it("มูลค่าของรายการที่ไม่มีราคาเป็น 0", () => assert.equal(inventoryValue({ onHand: 16, unitPrice: null }), 0));
});
