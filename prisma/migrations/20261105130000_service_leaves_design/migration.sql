-- วันลาของงานกราฟิก (G1) — งานกราฟิกไม่ใช่ RequestStream จึงให้ stream_id เป็น null ได้ และแยกด้วย target
ALTER TABLE "service_leaves" ALTER COLUMN "stream_id" DROP NOT NULL;
ALTER TABLE "service_leaves" ADD COLUMN "target" VARCHAR(10) NOT NULL DEFAULT 'stream';
CREATE INDEX "service_leaves_target_start_date_idx" ON "service_leaves"("target", "start_date");
