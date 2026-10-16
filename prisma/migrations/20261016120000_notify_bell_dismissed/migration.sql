-- ปุ่ม "ล้าง" ในกระดิ่งแบบรายคน (ผู้ใช้สั่ง 2569-10-16): ลายนิ้วมือของรายการที่ผู้ใช้ล้างไว้ — src/lib/bell-dismiss.ts
ALTER TABLE "notify_states"
  ADD COLUMN "bell_dismissed" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
