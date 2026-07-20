-- รหัสติดตามสำหรับผู้แจ้ง (Crockford base32 8 ตัว)
-- เขียนแบบ idempotent เพื่อให้รันซ้ำได้และไม่ต้องแตะ prod ล่วงหน้า
ALTER TABLE "repair_requests" ADD COLUMN IF NOT EXISTS "track_token" VARCHAR(8);
CREATE UNIQUE INDEX IF NOT EXISTS "repair_requests_track_token_key" ON "repair_requests"("track_token");
