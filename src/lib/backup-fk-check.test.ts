import test from "node:test";
import assert from "node:assert/strict";
import { checkBackupForeignKeys } from "./backup-fk-check";

test("checkBackupForeignKeys: แถวลูกที่ชี้หาแม่ที่มีจริง = ไม่มีปัญหา", () => {
  const r = checkBackupForeignKeys({
    assetCategories: [{ id: 5 }],
    assets: [{ id: 1, assetId: "A1", categoryId: 5, assignedTo: null }],
  });
  assert.deepEqual(r.filter((v) => v.relation.startsWith("Asset.category")), []);
});

test("checkBackupForeignKeys: แม่หายจากไฟล์ = รายงานพร้อมจำนวนและตัวอย่าง id", () => {
  const r = checkBackupForeignKeys({
    assetCategories: [{ id: 5 }],
    assets: [{ id: 1, categoryId: 9 }, { id: 2, categoryId: 9 }, { id: 3, categoryId: 5 }],
  });
  const v = r.find((x) => x.relation === "Asset.category → AssetCategory");
  assert.ok(v, JSON.stringify(r));
  assert.equal(v!.count, 2);
  assert.deepEqual(v!.sample, ["1", "2"]);
});

test("checkBackupForeignKeys: FK ที่เป็น null และตารางแม่ที่ไฟล์ไม่มี ไม่นับเป็นปัญหา", () => {
  const r = checkBackupForeignKeys({
    // employees ไม่มีในไฟล์ → ข้าม (missingTables รายงานแยก) · departmentId null → ข้าม
    assets: [{ id: 1, categoryId: null, assignedTo: 77, departmentId: null }],
  });
  assert.deepEqual(r, []);
});
