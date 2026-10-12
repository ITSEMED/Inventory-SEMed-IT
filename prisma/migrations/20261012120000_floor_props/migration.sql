-- ของวางบนผังชั้น (/network/floorplan): เฟอร์นิเจอร์/อุปกรณ์จากคลัง (src/lib/floorplan/props.pure.ts) ที่ผู้ใช้เลือกมาวาง ย้าย หมุน ย่อ/ขยายเอง
-- ผูกทะเบียนได้ชิ้นละ 1 เครื่อง และเครื่องหนึ่งผูกได้ชิ้นเดียวทั้งระบบ · ลบชั้น = ของหายตาม · ลบอุปกรณ์ = ของยังอยู่แต่ไม่ผูกทะเบียน
CREATE TABLE "floor_props" (
  "id" SERIAL NOT NULL,
  "floor_plan_id" INTEGER NOT NULL,
  "type" VARCHAR(30) NOT NULL,
  "x" DOUBLE PRECISION NOT NULL,
  "y" DOUBLE PRECISION NOT NULL,
  "rotation" INTEGER NOT NULL DEFAULT 0,
  "scale" DOUBLE PRECISION NOT NULL DEFAULT 1,
  "asset_id" INTEGER,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "floor_props_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "floor_props_asset_id_key" ON "floor_props"("asset_id");
CREATE INDEX "floor_props_floor_plan_id_idx" ON "floor_props"("floor_plan_id");
ALTER TABLE "floor_props" ADD CONSTRAINT "floor_props_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "floor_props" ADD CONSTRAINT "floor_props_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
