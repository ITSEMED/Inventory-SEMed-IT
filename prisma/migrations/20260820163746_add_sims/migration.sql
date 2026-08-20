-- CreateTable
CREATE TABLE "sims" (
    "id" SERIAL NOT NULL,
    "phone_number" VARCHAR(30) NOT NULL,
    "imei" VARCHAR(30),
    "carrier" VARCHAR(60),
    "sim_type" VARCHAR(30),
    "package_name" VARCHAR(120),
    "monthly_price" DECIMAL(12,2),
    "billing_cycle" VARCHAR(20),
    "expiry_date" DATE,
    "company_owned" BOOLEAN NOT NULL DEFAULT true,
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "holder_employee_id" INTEGER,
    "asset_id" INTEGER,
    "notes" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sims_phone_number_key" ON "sims"("phone_number");

-- CreateIndex
CREATE UNIQUE INDEX "sims_asset_id_key" ON "sims"("asset_id");

-- AddForeignKey
ALTER TABLE "sims" ADD CONSTRAINT "sims_holder_employee_id_fkey" FOREIGN KEY ("holder_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sims" ADD CONSTRAINT "sims_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
