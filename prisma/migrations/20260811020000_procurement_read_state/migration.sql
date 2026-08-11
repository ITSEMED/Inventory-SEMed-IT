-- "อ่านแล้ว/ยังไม่อ่าน" ต่อผู้ใช้สำหรับคำขอเบิก (procurement) — ไม่เคยมีกลไกนี้มาก่อนในระบบ
--
-- คำขอใหม่เข้ามาที่หน้า /procurement มักจมหายในลิสต์เมื่อมีหลายใบ ทำให้หาไม่เจอว่าใบไหน "ใหม่และยังไม่เปิดดู"
-- ตารางนี้บันทึกว่าใคร (userEmail) เปิดดูคำขอไหน (requestId) ไปแล้วเมื่อไหร่ — ไม่ผูก FK ไปยัง procurement_requests
-- เพื่อให้ลบคำขอ (soft-delete) ได้โดยไม่ต้อง cascade ตารางนี้ (ไม่มีผลเสียถ้าเหลือแถวกำพร้าอยู่บ้าง)
CREATE TABLE "procurement_request_reads" (
  "user_email" VARCHAR(120) NOT NULL,
  "request_id" INTEGER NOT NULL,
  "read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "procurement_request_reads_pkey" PRIMARY KEY ("user_email", "request_id")
);
