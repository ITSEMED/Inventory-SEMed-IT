-- รอบตรวจนับทรัพย์สินประจำปี (ISO Business Rule 8)
--
-- ตรวจฐานข้อมูลจริงก่อนออกแบบ: อุปกรณ์ active/spare 916 เครื่อง มี floor_room_id
-- ผูกไว้ 0 เครื่อง (ผังห้อง 22 ห้องที่วาดไว้เป็นคนละระบบ ยังไม่เคยเชื่อมกับอุปกรณ์เลย)
-- รอบแรกจึงมีหน้าที่จริงคือ "เดินยืนยัน/กรอกตำแหน่ง (location ข้อความอิสระ) ให้ครบ"
-- ไม่ใช่ตรวจว่าตรงกับผังห้อง — ไม่แตะตาราง/คอลัมน์เดิมเลยสักจุด เพิ่มตารางใหม่ล้วน ๆ

CREATE TYPE "StocktakeStatus" AS ENUM ('open', 'closed');
CREATE TYPE "StocktakeScanResult" AS ENUM ('matched', 'mismatch', 'unregistered');

CREATE TABLE "stocktake_sessions" (
    "id" SERIAL NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "title" VARCHAR(200),
    "status" "StocktakeStatus" NOT NULL DEFAULT 'open',
    "opened_by_email" VARCHAR(120),
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_by_email" VARCHAR(120),
    "closed_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stocktake_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stocktake_sessions_fiscal_year_idx" ON "stocktake_sessions"("fiscal_year");
CREATE INDEX "stocktake_sessions_status_idx" ON "stocktake_sessions"("status");

-- append-only: 1 แถวต่อ "การนับ 1 ครั้ง" — สองคนนับซ้ำ/นับห้องเดียวกันไม่ใช่บั๊ก ต้องสืบย้อนได้
CREATE TABLE "stocktake_scans" (
    "id" SERIAL NOT NULL,
    "session_id" INTEGER NOT NULL,
    "asset_id" INTEGER,
    "raw_code" VARCHAR(100) NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "result" "StocktakeScanResult" NOT NULL,
    "previous_location" VARCHAR(100),
    "scanned_location" VARCHAR(100) NOT NULL,
    "location_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "movement_id" INTEGER,
    "scanned_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stocktake_scans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stocktake_scans_movement_id_key" ON "stocktake_scans"("movement_id");
CREATE INDEX "stocktake_scans_session_id_idx" ON "stocktake_scans"("session_id");
CREATE INDEX "stocktake_scans_asset_id_idx" ON "stocktake_scans"("asset_id");
CREATE INDEX "stocktake_scans_session_id_asset_id_idx" ON "stocktake_scans"("session_id", "asset_id");

ALTER TABLE "stocktake_scans"
  ADD CONSTRAINT "stocktake_scans_session_id_fkey"
  FOREIGN KEY ("session_id") REFERENCES "stocktake_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stocktake_scans"
  ADD CONSTRAINT "stocktake_scans_asset_id_fkey"
  FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "stocktake_scans"
  ADD CONSTRAINT "stocktake_scans_movement_id_fkey"
  FOREIGN KEY ("movement_id") REFERENCES "asset_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
