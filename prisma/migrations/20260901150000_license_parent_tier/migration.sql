-- จัดกลุ่มลิขสิทธิ์ที่เป็น "แผนย่อยของซับสคริปชันเดียวกัน" ให้โชว์เป็นรายการเดียวในหน้า /software
--
-- เคสจริง: Microsoft 365 ซื้อมา 2 แผน (Business Basic ฿1,030/seat กับ Business Standard ฿3,450/seat)
-- คนละโควต้า คนละราคา คนละ seatSource — แยกเป็นคนละแถวถึงจะคิดเงิน/เช็คโควต้าได้ถูก แต่พอโชว์เรียง
-- กันในตารางแล้วดูเหมือนรายการซ้ำ ตัวนี้เลยผูกลูกไว้กับแม่เพื่อให้ UI จัดกลุ่มได้ ไม่ได้ยุบข้อมูลจริง
-- (รายงาน compliance / คลังคีย์ / ค่าใช้จ่ายต่อปี ยังอ่านทีละแถวเหมือนเดิม ตัวเลขจึงไม่เพี้ยน)
--
-- ON DELETE SET NULL: ลบแม่ทิ้ง ลูกต้องไม่หายตามไปด้วย แค่กลับไปเป็นรายการเดี่ยว
ALTER TABLE "software_licenses" ADD COLUMN "parent_license_id" INTEGER;

CREATE INDEX "software_licenses_parent_license_id_idx" ON "software_licenses"("parent_license_id");

ALTER TABLE "software_licenses" ADD CONSTRAINT "software_licenses_parent_license_id_fkey"
    FOREIGN KEY ("parent_license_id") REFERENCES "software_licenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
