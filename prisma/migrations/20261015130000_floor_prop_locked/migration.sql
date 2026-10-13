-- ล็อกของวางในชั้น: ชิ้นที่ล็อกกดเลือกและลากในฉากไม่ได้ แก้ไม่ได้ จนกว่าจะปลดล็อกจากรายการ (แบบเดียวกับ campus_props.locked)
ALTER TABLE "floor_props" ADD COLUMN "locked" BOOLEAN NOT NULL DEFAULT false;
