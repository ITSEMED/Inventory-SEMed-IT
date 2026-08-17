-- ทะเบียนซอฟต์แวร์ ISO 9001 (FM-IT-14) — แยกจาก software_licenses (SAM/seat-tracking) โดยตั้งใจ
-- เชื่อมกันได้แบบ optional ผ่าน software_license_id (1:1) สำหรับซอฟต์แวร์ที่มี seat/key จริง

CREATE TYPE "SoftwareRegisterType" AS ENUM ('internal', 'external');
CREATE TYPE "SoftwareRegisterCategory" AS ENUM ('APP', 'UTL', 'SYS');
CREATE TYPE "SoftwareRegisterStatus" AS ENUM ('active', 'cancelled');

CREATE TABLE "software_register_entries" (
    "id" SERIAL NOT NULL,
    "registration_no" VARCHAR(30) NOT NULL,
    "type" "SoftwareRegisterType" NOT NULL,
    "category" "SoftwareRegisterCategory" NOT NULL,
    "name" VARCHAR(300) NOT NULL,
    "description" TEXT,
    "license_type" VARCHAR(100),
    "installed_date" DATE,
    "installed_date_approx" BOOLEAN NOT NULL DEFAULT false,
    "expiry_date" DATE,
    "is_perpetual" BOOLEAN NOT NULL DEFAULT false,
    "price_note" VARCHAR(100),
    "on_pc" BOOLEAN NOT NULL DEFAULT false,
    "on_cloud" BOOLEAN NOT NULL DEFAULT false,
    "on_server" BOOLEAN NOT NULL DEFAULT false,
    "status" "SoftwareRegisterStatus" NOT NULL DEFAULT 'active',
    "cancelled_at" DATE,
    "cancelled_reason" TEXT,
    "software_license_id" INTEGER,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "software_register_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "software_register_entries_registration_no_key" ON "software_register_entries"("registration_no");
CREATE UNIQUE INDEX "software_register_entries_software_license_id_key" ON "software_register_entries"("software_license_id");
CREATE INDEX "software_register_entries_type_category_idx" ON "software_register_entries"("type", "category");
CREATE INDEX "software_register_entries_status_idx" ON "software_register_entries"("status");

ALTER TABLE "software_register_entries"
  ADD CONSTRAINT "software_register_entries_software_license_id_fkey"
  FOREIGN KEY ("software_license_id") REFERENCES "software_licenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "software_register_departments" (
    "id" SERIAL NOT NULL,
    "entry_id" INTEGER NOT NULL,
    "department_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "software_register_departments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "software_register_departments_entry_id_department_id_key" ON "software_register_departments"("entry_id", "department_id");

ALTER TABLE "software_register_departments"
  ADD CONSTRAINT "software_register_departments_entry_id_fkey"
  FOREIGN KEY ("entry_id") REFERENCES "software_register_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "software_register_departments"
  ADD CONSTRAINT "software_register_departments_department_id_fkey"
  FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
