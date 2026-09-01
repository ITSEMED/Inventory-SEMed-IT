-- Add hire_date / resign_date to employees (nullable, backfilled manually over time)
ALTER TABLE "employees" ADD COLUMN "hire_date" DATE;
ALTER TABLE "employees" ADD COLUMN "resign_date" DATE;
