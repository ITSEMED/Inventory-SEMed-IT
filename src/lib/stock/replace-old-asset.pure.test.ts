import { test } from "node:test";
import assert from "node:assert/strict";
import { oldAssetDispositionBlockReason } from "./replace-old-asset.pure";

const base = { assetId: "14040001", status: "active", isComputer: false, hasOpenRepairTicket: false };

test("oldAssetDispositionBlockReason: เครื่องปกติ ตั้งเป็นเสีย/หายได้", () => {
  assert.equal(oldAssetDispositionBlockReason(base, "retired"), null);
  assert.equal(oldAssetDispositionBlockReason(base, "lost"), null);
  assert.equal(oldAssetDispositionBlockReason({ ...base, status: "spare" }, "retired"), null);
});

test("oldAssetDispositionBlockReason: โอนออก/ปลดระวาง/สูญหายแล้ว — บล็อก", () => {
  for (const status of ["transferred", "retired", "lost"]) {
    assert.ok(oldAssetDispositionBlockReason({ ...base, status }, "retired"), status);
    assert.ok(oldAssetDispositionBlockReason({ ...base, status }, "lost"), status);
  }
});

test("oldAssetDispositionBlockReason: ใบซ่อมยังเปิดอยู่ — บล็อก", () => {
  assert.ok(oldAssetDispositionBlockReason({ ...base, hasOpenRepairTicket: true }, "retired"));
  assert.ok(oldAssetDispositionBlockReason({ ...base, status: "repair", hasOpenRepairTicket: true }, "lost"));
});

test("oldAssetDispositionBlockReason: คอมพิวเตอร์ปลดระวางทางนี้ไม่ได้ (ไม่มีบันทึกล้างข้อมูล) แต่แจ้งหายได้", () => {
  assert.ok(oldAssetDispositionBlockReason({ ...base, isComputer: true }, "retired"));
  assert.equal(oldAssetDispositionBlockReason({ ...base, isComputer: true }, "lost"), null);
});
