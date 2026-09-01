-- M365 license sync bookkeeping on employees
ALTER TABLE "employees" ADD COLUMN "m365_plan_manual_override" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "employees" ADD COLUMN "m365_mail" TEXT;
ALTER TABLE "employees" ADD COLUMN "m365_last_sync_at" TIMESTAMP(3);
