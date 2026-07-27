-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('requested', 'approved', 'picked_up', 'returned', 'cancelled');

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "is_loanable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "asset_loans" (
    "id" SERIAL NOT NULL,
    "loan_no" VARCHAR(30) NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "borrower_name" VARCHAR(100) NOT NULL,
    "borrower_surname" VARCHAR(100),
    "borrower_phone" VARCHAR(30),
    "department_id" INTEGER,
    "purpose" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "LoanStatus" NOT NULL DEFAULT 'requested',
    "signature_path" TEXT,
    "track_token" VARCHAR(8),
    "note" TEXT,
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "asset_loans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "asset_loans_loan_no_key" ON "asset_loans"("loan_no");

-- CreateIndex
CREATE UNIQUE INDEX "asset_loans_track_token_key" ON "asset_loans"("track_token");

-- CreateIndex
CREATE INDEX "asset_loans_asset_id_start_date_end_date_idx" ON "asset_loans"("asset_id", "start_date", "end_date");

-- AddForeignKey
ALTER TABLE "asset_loans" ADD CONSTRAINT "asset_loans_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_loans" ADD CONSTRAINT "asset_loans_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
