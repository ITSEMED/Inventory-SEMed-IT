-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('open', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "MaintenanceKind" AS ENUM ('corrective', 'preventive');

-- CreateTable
CREATE TABLE "maintenance_visits" (
    "id" SERIAL NOT NULL,
    "visit_no" VARCHAR(30) NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "kind" "MaintenanceKind" NOT NULL DEFAULT 'corrective',
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'open',
    "visit_date" DATE NOT NULL,
    "vendor_id" INTEGER,
    "vendor_name" VARCHAR(200),
    "technician_name" VARCHAR(100),
    "signature_path" TEXT,
    "signed_at" TIMESTAMP(3),
    "work_summary" TEXT,
    "labor_cost" DECIMAL(12,2),
    "parts_cost" DECIMAL(12,2),
    "total_cost" DECIMAL(12,2),
    "created_by_email" VARCHAR(120),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "maintenance_visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_parts" (
    "id" SERIAL NOT NULL,
    "visit_id" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "line_total" DECIMAL(12,2) NOT NULL,
    "remark" VARCHAR(300),

    CONSTRAINT "maintenance_parts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_visits_visit_no_key" ON "maintenance_visits"("visit_no");

-- CreateIndex
CREATE INDEX "maintenance_visits_asset_id_idx" ON "maintenance_visits"("asset_id");

-- CreateIndex
CREATE INDEX "maintenance_visits_status_idx" ON "maintenance_visits"("status");

-- CreateIndex
CREATE INDEX "maintenance_visits_visit_date_idx" ON "maintenance_visits"("visit_date");

-- CreateIndex
CREATE INDEX "maintenance_parts_visit_id_idx" ON "maintenance_parts"("visit_id");

-- AddForeignKey
ALTER TABLE "maintenance_visits" ADD CONSTRAINT "maintenance_visits_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_visits" ADD CONSTRAINT "maintenance_visits_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_parts" ADD CONSTRAINT "maintenance_parts_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "maintenance_visits"("id") ON DELETE CASCADE ON UPDATE CASCADE;
