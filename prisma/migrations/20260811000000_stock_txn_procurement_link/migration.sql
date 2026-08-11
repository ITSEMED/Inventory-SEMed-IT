-- เชื่อม StockTransaction → ProcurementRequestItem ที่ทำให้เกิดธุรกรรมนั้น (ไม่บังคับ)
--
-- เดิมไม่มีคอลัมน์นี้ ทำให้หน้ารายงานสต็อก/รายการเคลื่อนไหวไม่รู้ว่าธุรกรรมไหนมาจากคำขอเบิกใบไหน
-- (documentNo เก็บเลข PO ไม่ใช่เลขคำขอ — ใช้แทนกันไม่ได้) และหน้าคำขอเบิกไม่รู้ว่ารายการไหนถูกเบิกให้บริษัทใด
-- (recipientOrg อยู่บน StockTransaction เท่านั้น) เก็บเป็น Int เปล่าไม่ทำ Prisma relation ตามแบบ
-- ProcurementRequestItem.oldAssetId/createdAssetId ที่ตั้งใจไม่เพิ่ม back-relation array — batch-fetch เอาทีหลัง
--
-- รายการเก่าก่อน migration นี้จะไม่มีค่า (NULL) — ยอมรับได้ตามที่ตกลงกับผู้ใช้ระบบแล้ว
ALTER TABLE "stock_transactions" ADD COLUMN "procurement_request_item_id" INTEGER;
CREATE INDEX "stock_transactions_procurement_request_item_id_idx" ON "stock_transactions"("procurement_request_item_id");
