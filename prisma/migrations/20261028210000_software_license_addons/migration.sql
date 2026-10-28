-- แพ็กเกจเสริมของลิขสิทธิ์ซอฟต์แวร์ (เช่น PEAK แพ็กหลัก + เพิ่มผู้ใช้งาน) + ตัวเลือก "ราคานี้รวม VAT แล้ว"
-- เพิ่มคอลัมน์ที่มีค่าเริ่มต้น และเพิ่มตารางใหม่ ไม่แตะข้อมูลเดิม
ALTER TABLE "software_licenses" ADD COLUMN "price_includes_vat" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "software_license_addons" (
    "id" SERIAL NOT NULL,
    "license_id" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "quantity" INTEGER,
    "unit" VARCHAR(40),
    "billing_cycle" VARCHAR(10) NOT NULL,
    "price_mode" VARCHAR(10) NOT NULL DEFAULT 'flat',
    "price" DECIMAL(12,2),
    "price_includes_vat" BOOLEAN NOT NULL DEFAULT false,
    "start_date" DATE,
    "expiry_date" DATE,
    "follow_main_expiry" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "software_license_addons_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "software_license_addons_license_id_idx" ON "software_license_addons"("license_id");

ALTER TABLE "software_license_addons" ADD CONSTRAINT "software_license_addons_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "software_licenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
