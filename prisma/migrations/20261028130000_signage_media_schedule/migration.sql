-- กฎเวลาฉายของสื่อ [{days:[0-6]|date:"yyyy-mm-dd", from:"HH:MM", to:"HH:MM"}] — null = เล่นทั้งวัน (ตรรกะ src/lib/signage/schedule.pure.ts)
ALTER TABLE "signage_media" ADD COLUMN "schedule" JSONB;
