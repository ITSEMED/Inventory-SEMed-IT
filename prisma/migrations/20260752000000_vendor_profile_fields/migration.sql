-- AlterTable
ALTER TABLE "vendors" ADD COLUMN     "address" TEXT,
ADD COLUMN     "email" VARCHAR(150),
ADD COLUMN     "rating" SMALLINT,
ADD COLUMN     "service_type" VARCHAR(150),
ADD COLUMN     "tax_id" VARCHAR(20);
