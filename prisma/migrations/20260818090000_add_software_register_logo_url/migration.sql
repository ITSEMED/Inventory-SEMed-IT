-- เพิ่ม logo_url สำหรับโลโก้ซอฟต์แวร์ (Supabase Storage path, ต้อง sign URL ก่อนแสดง) — mirror SoftwareLicense.logoUrl
ALTER TABLE "software_register_entries" ADD COLUMN "logo_url" TEXT;
