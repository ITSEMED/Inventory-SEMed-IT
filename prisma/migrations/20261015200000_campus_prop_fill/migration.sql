-- ลานจอดรถ: ตั้งจำนวนรถที่จอดในลานได้ (สัดส่วนช่องที่มีรถ 0–1) — null = ค่าตั้งต้นของระบบ (ผู้ใช้สั่ง 2569-10-14)
ALTER TABLE "campus_props" ADD COLUMN "fill" DOUBLE PRECISION;
