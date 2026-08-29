-- AlterTable
ALTER TABLE "repair_tickets" ADD COLUMN     "wipe_method" "WipeMethod",
ADD COLUMN     "wipe_verified_by_email" VARCHAR(120);
