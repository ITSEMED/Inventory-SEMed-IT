-- แผนรับพนักงานใหม่ + เครื่องสำรองที่จองไว้ (docs/mockups/it-gaps-5-7.html ส่วนที่ 5)
CREATE TABLE "onboarding_plans" (
    "id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "start_date" DATE NOT NULL,
    "access_request_id" INTEGER,
    "handed_over_at" TIMESTAMP(3),
    "handed_over_by_email" VARCHAR(120),
    "cancelled_at" TIMESTAMP(3),
    "created_by_email" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "onboarding_reservations" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_reservations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "onboarding_plans_employee_id_key" ON "onboarding_plans"("employee_id");
CREATE INDEX "onboarding_plans_start_date_idx" ON "onboarding_plans"("start_date");
CREATE UNIQUE INDEX "onboarding_reservations_asset_id_key" ON "onboarding_reservations"("asset_id");
CREATE INDEX "onboarding_reservations_plan_id_idx" ON "onboarding_reservations"("plan_id");

ALTER TABLE "onboarding_plans" ADD CONSTRAINT "onboarding_plans_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "onboarding_plans" ADD CONSTRAINT "onboarding_plans_access_request_id_fkey" FOREIGN KEY ("access_request_id") REFERENCES "access_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "onboarding_reservations" ADD CONSTRAINT "onboarding_reservations_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "onboarding_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "onboarding_reservations" ADD CONSTRAINT "onboarding_reservations_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
