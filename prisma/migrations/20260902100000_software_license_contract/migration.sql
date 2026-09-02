-- ผูก SoftwareLicense เข้ากับ Contract (สัญญา/ใบสั่งซื้อของ vendor) ได้ — ให้หน้า /software/[id] ลิงก์ไปดู
-- เอกสารแนบ (ใบเสนอราคา/ใบส่งของ/ใบกำกับภาษี/เอกสาร license) ที่แนบไว้ที่สัญญาแทนการแนบซ้ำอีกชุด
ALTER TABLE "software_licenses" ADD COLUMN "contract_id" INTEGER;

ALTER TABLE "software_licenses"
  ADD CONSTRAINT "software_licenses_contract_id_fkey"
  FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "software_licenses_contract_id_idx" ON "software_licenses"("contract_id");
