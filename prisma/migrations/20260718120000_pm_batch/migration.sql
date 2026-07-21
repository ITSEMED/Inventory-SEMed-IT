-- CreateTable
CREATE TABLE "pm_batches" (
    "id" SERIAL NOT NULL,
    "batch_no" VARCHAR(30) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "device_type" "PmDeviceType" NOT NULL,
    "department_id" INTEGER,
    "assigned_to" INTEGER,
    "scheduled_date" DATE NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pm_batches_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "pm_schedules" ADD COLUMN "batch_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "pm_batches_batch_no_key" ON "pm_batches"("batch_no");

-- CreateIndex
CREATE INDEX "pm_batches_fiscal_year_idx" ON "pm_batches"("fiscal_year");

-- CreateIndex
CREATE INDEX "pm_schedules_batch_id_idx" ON "pm_schedules"("batch_id");

-- AddForeignKey
ALTER TABLE "pm_batches" ADD CONSTRAINT "pm_batches_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pm_batches" ADD CONSTRAINT "pm_batches_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pm_schedules" ADD CONSTRAINT "pm_schedules_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "pm_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
