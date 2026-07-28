-- ห้องที่ติดตั้งอุปกรณ์ (Site → FloorPlan → FloorRoom) สำหรับเดินตรวจนับ/PM เป็นห้อง
-- nullable + ไม่แตะคอลัมน์ `location` เดิม (ยังใช้เป็นข้อความอิสระต่อไป) → ปลอดภัยกับข้อมูลเดิมทั้งหมด

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "floor_room_id" INTEGER;

-- CreateIndex
CREATE INDEX "assets_floor_room_id_idx" ON "assets"("floor_room_id");

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_floor_room_id_fkey" FOREIGN KEY ("floor_room_id") REFERENCES "floor_rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
