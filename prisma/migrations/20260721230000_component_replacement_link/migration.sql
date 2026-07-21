-- โยงชิ้นส่วนเก่า → ชิ้นใหม่ที่มาแทน (เคลมได้ของใหม่ S/N คนละตัว)
-- เดิมทำได้แค่แก้ S/N ทับในแถวเดิม ซึ่งทำให้ประวัติหาย ตอบไม่ได้ว่าตัวเก่าคืออะไร เสียเมื่อไหร่
-- เขียนแบบ idempotent เพื่อให้รันซ้ำได้และไม่ต้องแตะ prod ล่วงหน้า
ALTER TABLE "asset_components" ADD COLUMN IF NOT EXISTS "replaced_by_id" INTEGER;

-- unique: ชิ้นใหม่หนึ่งตัวมาแทนชิ้นเก่าได้ตัวเดียว (กันโยงมั่ว)
CREATE UNIQUE INDEX IF NOT EXISTS "asset_components_replaced_by_id_key" ON "asset_components"("replaced_by_id");

DO $$ BEGIN
  ALTER TABLE "asset_components"
    ADD CONSTRAINT "asset_components_replaced_by_id_fkey"
    FOREIGN KEY ("replaced_by_id") REFERENCES "asset_components"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
