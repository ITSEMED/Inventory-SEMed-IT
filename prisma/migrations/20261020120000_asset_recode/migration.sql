-- เปลี่ยนรหัสทรัพย์สิน (ผู้ใช้ขอ 2569-10-20) — src/lib/actions/asset-recode.ts
ALTER TYPE "MovementType" ADD VALUE 'recode';

ALTER TABLE "assets" ADD COLUMN "previous_asset_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE INDEX "assets_previous_asset_ids_idx" ON "assets" USING GIN ("previous_asset_ids");

CREATE TABLE "asset_recodes" (
  "id" SERIAL NOT NULL,
  "asset_id" INTEGER NOT NULL,
  "old_asset_id" VARCHAR(20) NOT NULL,
  "new_asset_id" VARCHAR(20) NOT NULL,
  "old_device_name" VARCHAR(100),
  "new_device_name" VARCHAR(100),
  "from_department_id" INTEGER,
  "to_department_id" INTEGER,
  "reason" TEXT NOT NULL,
  "batch_id" VARCHAR(40),
  "by_email" VARCHAR(120),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "asset_recodes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "asset_recodes_asset_id_idx" ON "asset_recodes"("asset_id");
CREATE INDEX "asset_recodes_created_at_idx" ON "asset_recodes"("created_at");
ALTER TABLE "asset_recodes" ADD CONSTRAINT "asset_recodes_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "asset_recodes" ADD CONSTRAINT "asset_recodes_from_department_id_fkey" FOREIGN KEY ("from_department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "asset_recodes" ADD CONSTRAINT "asset_recodes_to_department_id_fkey" FOREIGN KEY ("to_department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
