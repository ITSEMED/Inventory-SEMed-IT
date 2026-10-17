import { test } from "node:test";
import assert from "node:assert/strict";
import { computeNextAssetId, computeNextDeptAssetId, deptAssetIdPrefix, incrementAssetId, usesDeptAssetId } from "./asset-id";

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

// รหัสผูกแผนก (หมวด 01/02) — ตัวเลขจากทะเบียนจอภาพจริง 2569-10-17
const monitors = ["16002001", "16002014", "15002001", "15002014", "2001", "2017", "2019"];

test("ผูกแผนก: ประมวลผล (1600) ได้ 16002015 ไม่ใช่ต่อจากรหัสสั้น 2019", () => {
  assert.equal(computeNextDeptAssetId("02", "1600", monitors), "16002015");
});

test("ผูกแผนก: ไอที (1500) ได้ 15002015 — แต่ละแผนกนับลำดับของตัวเอง", () => {
  assert.equal(computeNextDeptAssetId("02", "1500", monitors), "15002015");
});

test("ผูกแผนก: แผนกที่ยังไม่มีจอเลยเริ่ม 001", () => {
  assert.equal(computeNextDeptAssetId("02", "1810", monitors), "18102001");
});

test("ผูกแผนก: หมวดคอมพิวเตอร์ใช้เลขหมวด 1 ไม่นับรหัสของจอ", () => {
  assert.equal(computeNextDeptAssetId("01", "1600", ["16001025", ...monitors]), "16001026");
});

test("prefix ของแผนก = 4 หลักที่พบบ่อยสุด ข้ามรหัสที่ไม่ใช่ 8 หลัก", () => {
  assert.equal(deptAssetIdPrefix(["16002001", "16001003", "11002001", "2018", "PR-001"]), "1600");
  assert.equal(deptAssetIdPrefix(["2018", "2019"]), null);
  assert.equal(deptAssetIdPrefix(["14002001", "11002001"]), "1100"); // เสมอกัน → เลขน้อยกว่า
});

test("ใช้รหัสผูกแผนกเฉพาะหมวด 01 และ 02", () => {
  assert.equal(usesDeptAssetId("01"), true);
  assert.equal(usesDeptAssetId("02"), true);
  assert.equal(usesDeptAssetId("12"), false);
});

test("แถวเสริม: บวกเลขท้ายสุด คงความกว้าง (เดิมตัด prefix เลขหมวดออกได้ 26002016)", () => {
  assert.equal(incrementAssetId("16002015", 1), "16002016");
  assert.equal(incrementAssetId("11034", 2), "11036");
  assert.equal(incrementAssetId("AP-009", 1), "AP-010");
  assert.equal(incrementAssetId("ABC", 1), "");
});
