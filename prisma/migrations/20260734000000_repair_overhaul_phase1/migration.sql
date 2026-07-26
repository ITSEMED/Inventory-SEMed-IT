-- ก้อน 1 (repair-system-overhaul-plan): ฐานรากสำหรับยกเครื่องระบบซ่อม/บำรุงรักษา/คลัง
-- NB: ตัด 2 บรรทัด drift ที่ไม่เกี่ยวกับรอบนี้ออกจาก `migrate diff` ดิบ (ตามขั้นตอนใน broken-migration-history):
--   - DROP INDEX "repair_requests_deleted_at_idx" (ดัชนีเก่าใน DB ที่ไม่มีใน schema อยู่ก่อนแล้ว)
--   - ALTER TABLE "ups_batteries" ... SET DEFAULT CURRENT_TIMESTAMP (ความต่างเดิมระหว่าง DB กับ schema)

-- AlterEnum — เพิ่มชนิดงานซ่อม "ภายใน" (ประตูเดียว 3 ชนิด: repair=ส่งซ่อมภายนอก, claim=เคลม, internal=ซ่อมเอง)
ALTER TYPE "RepairType" ADD VALUE 'internal';

-- AlterTable — ประวัติช่างเข้าซ่อม: วันจบงานแยกจากวันที่เข้า (เข้า 25 จบ 28 เป็นเรื่องปกติ)
ALTER TABLE "maintenance_visits" ADD COLUMN     "completed_date" DATE;

-- AlterTable — ใบซ่อม: อนุมัติเมื่อค่าใช้จ่ายเกินวงเงิน (ทวงไม่บล็อก แต่ปิดงานไม่ได้จนอนุมัติ)
ALTER TABLE "repair_tickets" ADD COLUMN     "approved_at" TIMESTAMP(3),
ADD COLUMN     "approved_by" INTEGER;

-- AlterTable — ราคา/หน่วยผูกกับ "ครั้งที่ซื้อ" ไม่ใช่กับตัวสินค้า (เก็บประวัติราคา+ร้านต่อรอบ)
ALTER TABLE "stock_transactions" ADD COLUMN     "unit_price" DECIMAL(12,2);

-- CreateTable — ความคิดเห็น/ไทม์ไลน์การพูดคุยในใบซ่อม
CREATE TABLE "repair_comments" (
    "id" SERIAL NOT NULL,
    "repair_ticket_id" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "author_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "repair_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable — ลายเซ็นช่างต่อรอบที่เข้า (1 งานมีช่างหลายคน/หลายรอบได้ ไม่ทับลายเซ็นเดิม)
CREATE TABLE "maintenance_signers" (
    "id" SERIAL NOT NULL,
    "visit_id" INTEGER NOT NULL,
    "technician_name" VARCHAR(100) NOT NULL,
    "signature_path" TEXT NOT NULL,
    "signed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" VARCHAR(300),

    CONSTRAINT "maintenance_signers_pkey" PRIMARY KEY ("id")
);

-- CreateTable — ไฟล์แนบงานช่างเข้าหน้างาน (รูปอะไหล่/บิล หลายไฟล์ — เดิมแนบได้แค่ลายเซ็นเดียว)
CREATE TABLE "maintenance_attachments" (
    "id" SERIAL NOT NULL,
    "visit_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "kind" VARCHAR(30),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "repair_comments_repair_ticket_id_idx" ON "repair_comments"("repair_ticket_id");

-- CreateIndex
CREATE INDEX "maintenance_signers_visit_id_idx" ON "maintenance_signers"("visit_id");

-- CreateIndex
CREATE INDEX "maintenance_attachments_visit_id_idx" ON "maintenance_attachments"("visit_id");

-- AddForeignKey
ALTER TABLE "repair_tickets" ADD CONSTRAINT "repair_tickets_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "repair_comments" ADD CONSTRAINT "repair_comments_repair_ticket_id_fkey" FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_signers" ADD CONSTRAINT "maintenance_signers_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "maintenance_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_attachments" ADD CONSTRAINT "maintenance_attachments_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "maintenance_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill — ย้ายลายเซ็นเดิม (คอลัมน์เดี่ยว signature_path) เข้า maintenance_signers
-- เพื่อไม่ให้ข้อมูลหายตอนย้าย UI ไปอ่านจากตารางใหม่ (รองรับหลายคน/หลายรอบ)
-- คอลัมน์เดิมยังอยู่ (deprecated ไม่ลบ) — เผื่อ rollback
INSERT INTO "maintenance_signers" ("visit_id", "technician_name", "signature_path", "signed_at")
SELECT "id", COALESCE("technician_name", 'ไม่ระบุชื่อช่าง'), "signature_path", COALESCE("signed_at", "created_at")
FROM "maintenance_visits"
WHERE "signature_path" IS NOT NULL;
