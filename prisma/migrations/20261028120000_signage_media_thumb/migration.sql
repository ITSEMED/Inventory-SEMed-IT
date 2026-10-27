-- ภาพย่อ JPEG เล็ก (~320px) ที่เบราว์เซอร์สร้างตอนอัปโหลด — ใช้แสดงในหลังบ้านแทนแถบสี (null = สื่อเก่า/เว็บ ใช้สีเดิม)
ALTER TABLE "signage_media" ADD COLUMN "thumb_path" TEXT;
