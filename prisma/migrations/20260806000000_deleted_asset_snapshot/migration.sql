-- ถังขยะของอุปกรณ์ที่คีย์ผิด/ซ้ำ (ลบจริง ไม่ใช่ปลดระวาง) — additive ล้วน ไม่มี FK ไม่แตะตารางเดิม
CREATE TABLE "deleted_asset_snapshots" (
    "id" SERIAL NOT NULL,
    "asset_id" VARCHAR(20) NOT NULL,
    "category_code" VARCHAR(10) NOT NULL,
    "label" VARCHAR(200),
    "payload" JSONB NOT NULL,
    "deleted_by_email" VARCHAR(120),
    "deleted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deleted_asset_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "deleted_asset_snapshots_deleted_at_idx" ON "deleted_asset_snapshots"("deleted_at");
CREATE INDEX "deleted_asset_snapshots_asset_id_idx" ON "deleted_asset_snapshots"("asset_id");
