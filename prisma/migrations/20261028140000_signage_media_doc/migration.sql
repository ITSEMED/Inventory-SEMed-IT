-- สไลด์ข้อความ (สื่อ kind = "text") — เอกสาร JSON ตาม src/lib/signage/slide-doc.pure.ts
ALTER TABLE "signage_media" ADD COLUMN "doc" JSONB;
