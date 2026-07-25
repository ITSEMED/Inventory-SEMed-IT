-- เพิ่มเลขประกัน (แยกจาก S/N) และราคาต่อก้อน ให้แบตเตอรี่ UPS แต่ละก้อน
ALTER TABLE "ups_batteries" ADD COLUMN "warranty_no" VARCHAR(100);
ALTER TABLE "ups_batteries" ADD COLUMN "price" DECIMAL(12,2);
