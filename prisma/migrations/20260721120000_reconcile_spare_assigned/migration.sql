-- Data reconciliation: อุปกรณ์ที่ "มีผู้ถือครอง" (assigned_to != null) ต้องมีสถานะ active
-- Business Rule 2 กำหนดว่า spare/retired/lost ต้องไม่มีเจ้าของ แต่ข้อมูลที่ import จาก Excel
-- ตั้ง assigned_to (จากคอลัมน์ชื่อผู้ใช้) และ status (จากคอลัมน์สถานะ) แยกกัน จึงเกิดเคส
-- spare + มีผู้ใช้ ทำให้หน้าอุปกรณ์ขึ้นปุ่ม "เบิก" ผิด — คำสั่งนี้ปรับให้สอดคล้อง (idempotent)
UPDATE "assets"
SET status = 'active',
    assigned_date = COALESCE(assigned_date, date_added, CURRENT_DATE)
WHERE assigned_to IS NOT NULL AND status = 'spare';
