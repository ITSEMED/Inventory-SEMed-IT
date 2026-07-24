import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidAssetId, dateProblems, findDuplicateSerials } from "./predicates";

test("isValidAssetId: SSCCNNNN ที่ถูกต้อง", () => {
  assert.equal(isValidAssetId("11001005"), true);
  assert.equal(isValidAssetId("110105"), true); // 6 หลักขั้นต่ำ
});

test("isValidAssetId: ผิดฟอร์แมต", () => {
  assert.equal(isValidAssetId("AP001"), false); // มีตัวอักษร
  assert.equal(isValidAssetId("1105"), false);   // สั้นกว่า 6 หลัก
  assert.equal(isValidAssetId(""), false);
  assert.equal(isValidAssetId("1100 05"), false); // มีช่องว่าง
});

test("dateProblems: warrantyEnd ก่อน dateAdded", () => {
  const probs = dateProblems({
    dateAdded: new Date("2024-01-10"),
    warrantyEnd: new Date("2023-01-10"),
    assignedDate: null,
  });
  assert.equal(probs.length, 1);
  assert.match(probs[0], /ประกัน/);
});

test("dateProblems: assignedDate ก่อน dateAdded", () => {
  const probs = dateProblems({
    dateAdded: new Date("2024-01-10"),
    warrantyEnd: null,
    assignedDate: new Date("2023-12-01"),
  });
  assert.equal(probs.length, 1);
  assert.match(probs[0], /จ่าย|มอบ/);
});

test("dateProblems: ไม่มีปัญหา → ว่าง", () => {
  assert.deepEqual(
    dateProblems({ dateAdded: new Date("2024-01-01"), warrantyEnd: new Date("2027-01-01"), assignedDate: new Date("2024-02-01") }),
    []
  );
});

test("dateProblems: dateAdded เป็น null → ตรวจไม่ได้ ไม่ถือว่าผิด", () => {
  assert.deepEqual(dateProblems({ dateAdded: null, warrantyEnd: new Date("2020-01-01"), assignedDate: null }), []);
});

test("findDuplicateSerials: จับซ้ำ (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย)", () => {
  const dups = findDuplicateSerials([
    { assetId: "A1", serialNo: "SN-1" },
    { assetId: "A2", serialNo: " sn-1 " },
    { assetId: "A3", serialNo: "SN-2" },
  ]);
  assert.equal(dups.length, 2);
  const a1 = dups.find((d) => d.assetId === "A1")!;
  assert.deepEqual(a1.others, ["A2"]);
});

test("findDuplicateSerials: ข้าม null/ว่าง", () => {
  const dups = findDuplicateSerials([
    { assetId: "A1", serialNo: null },
    { assetId: "A2", serialNo: "" },
    { assetId: "A3", serialNo: "   " },
  ]);
  assert.deepEqual(dups, []);
});
