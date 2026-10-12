-- ตัววาดผังแบบใหม่ (/network/floorplan โหมดแก้ไข): ประเภทการใช้งานห้อง, ตัดมุมห้อง, ช่องเปิดบนผนัง (ประตู/หน้าต่าง),
-- ผนังกั้นอิสระ, รูปแปลนพื้นหลังต่อชั้น · ทุกคอลัมน์ใหม่เป็น nullable/มี default ห้องเดิมไม่เปลี่ยนพฤติกรรม
ALTER TABLE "floor_plans" ADD COLUMN "bg_image_url" TEXT, ADD COLUMN "bg_opacity" DOUBLE PRECISION NOT NULL DEFAULT 0.4;
ALTER TABLE "floor_rooms" ADD COLUMN "usage" VARCHAR(20), ADD COLUMN "cut_corner" VARCHAR(2), ADD COLUMN "cut_w" DOUBLE PRECISION, ADD COLUMN "cut_h" DOUBLE PRECISION;

CREATE TABLE "floor_openings" (
  "id" SERIAL NOT NULL,
  "floor_plan_id" INTEGER NOT NULL,
  "room_id" INTEGER NOT NULL,
  "side" VARCHAR(1) NOT NULL,
  "pos" DOUBLE PRECISION NOT NULL,
  "type" VARCHAR(30) NOT NULL,
  "width" DOUBLE PRECISION NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "floor_openings_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "floor_openings_floor_plan_id_idx" ON "floor_openings"("floor_plan_id");
CREATE INDEX "floor_openings_room_id_idx" ON "floor_openings"("room_id");
ALTER TABLE "floor_openings" ADD CONSTRAINT "floor_openings_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "floor_openings" ADD CONSTRAINT "floor_openings_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "floor_rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "floor_partitions" (
  "id" SERIAL NOT NULL,
  "floor_plan_id" INTEGER NOT NULL,
  "x1" DOUBLE PRECISION NOT NULL,
  "y1" DOUBLE PRECISION NOT NULL,
  "x2" DOUBLE PRECISION NOT NULL,
  "y2" DOUBLE PRECISION NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "floor_partitions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "floor_partitions_floor_plan_id_idx" ON "floor_partitions"("floor_plan_id");
ALTER TABLE "floor_partitions" ADD CONSTRAINT "floor_partitions_floor_plan_id_fkey" FOREIGN KEY ("floor_plan_id") REFERENCES "floor_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
