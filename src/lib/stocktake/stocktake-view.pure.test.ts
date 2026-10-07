import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPlaces, countedPercent, isAtPlace, placeKeyOf, placesLeft, PLACE_UNSET_LABEL } from "./stocktake-view.pure";

describe("placeKeyOf", () => {
  it("ตัดช่องว่างหัวท้าย และไม่แตะตัวพิมพ์ (ให้ตรงกับที่ recordScan เทียบ)", () => {
    assert.equal(placeKeyOf("  อาคาร 115 ชั้น 3 "), "อาคาร 115 ชั้น 3");
    assert.equal(placeKeyOf("IT"), "IT");
  });
  it("ว่าง ขีด และ N/A ไม่นับเป็นที่ตั้ง", () => {
    for (const v of [null, undefined, "", "   ", "-", "N/A", "n/a", "NA"]) assert.equal(placeKeyOf(v), null);
  });
});

describe("buildPlaces", () => {
  const assets = [
    { id: 1, location: "อาคาร 115 ชั้น 3" },
    { id: 2, location: "อาคาร 115 ชั้น 3 " },
    { id: 3, location: "คลัง IT" },
    { id: 4, location: null },
    { id: 5, location: "N/A" },
    { id: 6, location: "" },
  ];

  it("รวมตามที่ตั้ง เรียงจากมากไปน้อย กลุ่มยังไม่ระบุอยู่ท้ายแม้มีมากที่สุด", () => {
    const places = buildPlaces(assets, [], []);
    assert.deepEqual(places.map((p) => [p.label, p.expected]), [
      ["อาคาร 115 ชั้น 3", 2],
      ["คลัง IT", 1],
      [PLACE_UNSET_LABEL, 3],
    ]);
    assert.equal(places[2].key, null);
  });

  it("นับแล้วและตำแหน่งไม่ตรงนับตามที่ตั้งในทะเบียนของเครื่อง", () => {
    const places = buildPlaces(assets, [1, 2, 4], [2, 4]);
    assert.deepEqual(places.map((p) => [p.counted, p.mismatch]), [[2, 1], [0, 0], [1, 1]]);
  });

  it("เครื่องที่ไม่อยู่ในรายการนับแล้ว ไม่ถูกนับเป็นตำแหน่งไม่ตรง", () => {
    const places = buildPlaces(assets, [], [1]);
    assert.equal(places[0].mismatch, 0);
  });

  it("ผลรวมของทุกจุดเท่ากับจำนวนเครื่องทั้งหมด", () => {
    const places = buildPlaces(assets, [1, 3], []);
    assert.equal(places.reduce((s, p) => s + p.expected, 0), assets.length);
    assert.equal(places.reduce((s, p) => s + p.counted, 0), 2);
  });
});

describe("countedPercent", () => {
  it("ปัดเป็นจำนวนเต็ม และไม่หารด้วยศูนย์", () => {
    assert.equal(countedPercent(312, 870), 36);
    assert.equal(countedPercent(0, 0), 0);
  });
});

describe("isAtPlace / placesLeft", () => {
  it("เทียบจุดหลังตัดช่องว่าง และกลุ่มยังไม่ระบุจับคู่กับค่าว่างทุกแบบ", () => {
    assert.equal(isAtPlace(" คลัง IT ", "คลัง IT"), true);
    assert.equal(isAtPlace("N/A", null), true);
    assert.equal(isAtPlace("คลัง IT", null), false);
  });
  it("จุดที่ยังเหลือไม่รวมจุดที่นับครบและกลุ่มยังไม่ระบุ", () => {
    const places = buildPlaces(
      [{ id: 1, location: "ก" }, { id: 2, location: "ข" }, { id: 3, location: null }],
      [1], [],
    );
    assert.deepEqual(placesLeft(places).map((p) => p.label), ["ข"]);
  });
});
