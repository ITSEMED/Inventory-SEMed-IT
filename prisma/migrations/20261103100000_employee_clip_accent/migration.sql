-- สีประจำตัวจากคลิปโปรไฟล์ (/performance): #rrggbb หาตอนอัปโหลดคลิป · null = ใช้สีสำรองตามลำดับในทีม
ALTER TABLE "employees" ADD COLUMN "clip_accent" VARCHAR(7);
