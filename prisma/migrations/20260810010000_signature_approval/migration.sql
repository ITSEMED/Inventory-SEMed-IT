-- ลายเซ็นประจำตัว (ผู้อนุมัติ) + บันทึกผู้อนุมัติการยืม-คืนที่ขาดหายมาก่อน
--
-- AppUser.signature_path: path ใน Storage bucket asset-media (ตามแพตเทิร์นเดียวกับ photo_path)
-- ไม่ใช่ base64 ใน DB — signed URL อายุสั้นตอน render เท่านั้น ไม่ cache ยาวเหมือนรูปโปรไฟล์
ALTER TABLE "app_users" ADD COLUMN "signature_path" TEXT;
-- ต่อผู้ใช้ ไม่ใช่ global — ผู้อนุมัติแต่ละคนสบายใจโชว์ภาพลายเซ็นตัวเองบนเอกสารไม่เท่ากัน
-- ปิดโดย default เสมอ แม้ตั้งลายเซ็นไว้แล้วก็ต้องกดเปิดเองถึงจะโชว์ภาพ (บล็อกอนุมัติอิเล็กทรอนิกส์
-- ยังโชว์เสมออยู่แล้วไม่ว่าค่านี้จะเป็นอะไร — ดู pdf-signature.tsx)
ALTER TABLE "app_users" ADD COLUMN "show_signature_image" BOOLEAN NOT NULL DEFAULT false;

-- AssetLoan เดิม approveLoan() เขียนแค่ status — ไม่เคยบันทึกว่าใครอนุมัติเลย ทำให้พิมพ์ใบยืม
-- ไม่มีชื่อผู้อนุมัติให้แสดง (ต่างจาก RepairTicket ที่มี approved_by/approved_at อยู่แล้ว)
ALTER TABLE "asset_loans" ADD COLUMN "approved_by_employee_id" INTEGER;
ALTER TABLE "asset_loans" ADD COLUMN "approved_by_name" VARCHAR(100);
ALTER TABLE "asset_loans" ADD COLUMN "approved_at" TIMESTAMP(3);

ALTER TABLE "asset_loans" ADD CONSTRAINT "asset_loans_approved_by_employee_id_fkey"
  FOREIGN KEY ("approved_by_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
