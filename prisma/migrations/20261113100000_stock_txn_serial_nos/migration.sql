-- S/N รายชิ้นตอนจ่ายของสิ้นเปลือง/ส่งมอบให้ลูกค้า (ไม่บังคับ)
ALTER TABLE "stock_transactions" ADD COLUMN "serial_nos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
