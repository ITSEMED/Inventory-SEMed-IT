-- เพิ่ม image_url สำหรับรูปอุปกรณ์สต็อก (Supabase Storage path) — mirror SoftwareLicense.logoUrl pattern
ALTER TABLE "stock_items" ADD COLUMN "image_url" TEXT;
