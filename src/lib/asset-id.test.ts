import { test } from "node:test";
import assert from "node:assert/strict";
import { computeNextAssetId } from "./asset-id";

test("คง zero-padding: 11034 → 11035 (bug เดิมได้ 1135)", () => {
  assert.equal(computeNextAssetId("11", ["11034"]), "11035");
});

test("เลือกความกว้าง suffix มากสุด และ max sequence", () => {
  assert.equal(computeNextAssetId("AP", ["AP1", "AP2", "AP10"]), "AP11");
});

test("suffix กว้าง 3 คงศูนย์นำ", () => {
  assert.equal(computeNextAssetId("AP", ["AP005"]), "AP006");
});

test("ข้าม id ที่ prefix ไม่ตรง", () => {
  assert.equal(computeNextAssetId("AP", ["XX99", "AP05"]), "AP06");
});

test("ข้าม suffix ที่ไม่ใช่ตัวเลขล้วน", () => {
  assert.equal(computeNextAssetId("AP", ["APxx", "AP07"]), "AP08");
});

test("รายการว่าง → ลำดับแรก (ไม่ pad)", () => {
  assert.equal(computeNextAssetId("AP", []), "AP1");
});

test("ข้ามเลขที่มีช่องว่าง/ไม่ได้ต่อเนื่อง เลือก max", () => {
  assert.equal(computeNextAssetId("11", ["11001", "11003", "11002"]), "11004");
});
