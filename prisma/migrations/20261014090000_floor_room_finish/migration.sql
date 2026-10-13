-- วัสดุพื้นและสีผนังของห้องที่ผู้ใช้เลือกเอง (กระเบื้องขาวลายหินอ่อน ไม้ลามิเนต ผนังลายไม้ ฯลฯ — src/lib/floorplan/finishes.pure.ts) · null = ตามชนิดห้อง (ผู้ใช้สั่ง 2569-10-13)
ALTER TABLE "floor_rooms" ADD COLUMN "floor_finish" VARCHAR(20), ADD COLUMN "wall_finish" VARCHAR(20);
