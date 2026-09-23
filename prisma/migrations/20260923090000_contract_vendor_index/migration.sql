-- ยกเครื่องโมดูลผู้ให้บริการ/สัญญา (2569-09-23) — /vendors, /vendors/[vendorId], /contracts (ใหม่)
-- และ /contracts/[contractNo] (ใหม่) ล้วนกรอง Contract ด้วย vendorId แต่ Contract มี index
-- แค่ @@index([siteId]) กับ @@index([endDate]) เท่านั้น ไม่มี index บน vendor_id เลย
CREATE INDEX "contracts_vendor_id_idx" ON "contracts"("vendor_id");
