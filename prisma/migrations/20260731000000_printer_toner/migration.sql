-- ประวัติการเปลี่ยนหมึกปริ้นเตอร์/เครื่องถ่ายเอกสาร (คิดต้นทุนหมึกต่อเครื่อง)
CREATE TABLE "printer_toner_replacements" (
  "id" SERIAL NOT NULL,
  "asset_id" INTEGER NOT NULL,
  "replaced_date" DATE NOT NULL,
  "cartridge_model" VARCHAR(100),
  "color" VARCHAR(30),
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "serial_no" VARCHAR(100),
  "price" DECIMAL(12,2),
  "page_count" INTEGER,
  "vendor_id" INTEGER,
  "performed_by" INTEGER,
  "notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "printer_toner_replacements_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "printer_toner_replacements_asset_id_idx" ON "printer_toner_replacements"("asset_id");
ALTER TABLE "printer_toner_replacements" ADD CONSTRAINT "printer_toner_replacements_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "printer_toner_replacements" ADD CONSTRAINT "printer_toner_replacements_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "printer_toner_replacements" ADD CONSTRAINT "printer_toner_replacements_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
