-- คำขอสิทธิ์ที่ยื่นผิดช่อง (เช่น ติดตั้ง driver, ลืมรหัสผ่าน) ย้ายไปเป็นคำร้อง IT support ได้ (2569-10-26)
-- ใบเดิมปิดเป็น cancelled + ชี้ไปคำร้องใบใหม่ — หน้าติดตามของผู้ขอพาไปคำร้องใบใหม่ด้วยรหัสเดิม
ALTER TABLE "access_requests" ADD COLUMN "moved_to_request_id" INTEGER;
ALTER TABLE "access_requests" ADD COLUMN "moved_at" TIMESTAMP(3);
ALTER TABLE "access_requests" ADD COLUMN "moved_by_email" VARCHAR(120);

CREATE UNIQUE INDEX "access_requests_moved_to_request_id_key" ON "access_requests"("moved_to_request_id");

ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_moved_to_request_id_fkey"
  FOREIGN KEY ("moved_to_request_id") REFERENCES "repair_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
