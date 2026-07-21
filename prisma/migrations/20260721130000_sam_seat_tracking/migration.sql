-- SAM seat tracking + employee nickname/M365 plan (คอลัมน์ใหม่ทั้งหมด nullable → ปลอดภัย ไม่กระทบข้อมูลเดิม)
ALTER TABLE "employees" ADD COLUMN "nickname" VARCHAR(50);
ALTER TABLE "employees" ADD COLUMN "m365_plan" VARCHAR(20);

ALTER TABLE "software_licenses" ADD COLUMN "price_per_seat" DECIMAL(12,2);
ALTER TABLE "software_licenses" ADD COLUMN "seat_source" VARCHAR(30);
ALTER TABLE "software_licenses" ADD COLUMN "cancelled_at" TIMESTAMP(3);
