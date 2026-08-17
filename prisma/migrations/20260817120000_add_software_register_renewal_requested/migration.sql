-- เพิ่ม renewal_requested (แยก "รอต่ออายุ" ออกจาก "ใกล้หมดอายุ" ที่คำนวณจาก expiry_date)
ALTER TABLE "software_register_entries" ADD COLUMN "renewal_requested" BOOLEAN NOT NULL DEFAULT false;
