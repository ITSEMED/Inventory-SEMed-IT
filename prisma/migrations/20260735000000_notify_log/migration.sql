-- ก้อน 6 (repair-system-overhaul-plan): Telegram + ย้าย Discord เข้าหน้าตั้งค่า
-- NB: ตัด 2 บรรทัด drift ที่ไม่เกี่ยวกับรอบนี้ออก (ดู broken-migration-history):
--   - DROP INDEX "repair_requests_deleted_at_idx"
--   - ALTER TABLE "ups_batteries" ... SET DEFAULT CURRENT_TIMESTAMP

-- CreateEnum
CREATE TYPE "NotifyChannel" AS ENUM ('discord', 'telegram');

-- CreateTable — ประวัติการส่งแจ้งเตือนออกช่องทางภายนอก (ทดสอบ + อัตโนมัติจาก cron)
CREATE TABLE "notify_logs" (
    "id" SERIAL NOT NULL,
    "channel" "NotifyChannel" NOT NULL,
    "success" BOOLEAN NOT NULL,
    "message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notify_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notify_logs_created_at_idx" ON "notify_logs"("created_at");
