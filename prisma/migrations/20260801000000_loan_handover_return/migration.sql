-- CreateEnum
CREATE TYPE "LoanConditionGrade" AS ENUM ('good', 'minor_flaw', 'damaged');

-- CreateEnum
CREATE TYPE "LoanAttachmentPhase" AS ENUM ('handover', 'returned');

-- AlterTable
ALTER TABLE "asset_loans" ADD COLUMN     "handover_accessories" JSONB,
ADD COLUMN     "handover_at" DATE,
ADD COLUMN     "handover_by_employee_id" INTEGER,
ADD COLUMN     "handover_by_name" VARCHAR(100),
ADD COLUMN     "handover_condition" "LoanConditionGrade",
ADD COLUMN     "handover_note" TEXT,
ADD COLUMN     "handover_signature_path" TEXT,
ADD COLUMN     "handover_to_employee_id" INTEGER,
ADD COLUMN     "handover_to_name" VARCHAR(100),
ADD COLUMN     "request_group_token" VARCHAR(8),
ADD COLUMN     "returned_accessories" JSONB,
ADD COLUMN     "returned_at" DATE,
ADD COLUMN     "returned_by_employee_id" INTEGER,
ADD COLUMN     "returned_by_name" VARCHAR(100),
ADD COLUMN     "returned_condition" "LoanConditionGrade",
ADD COLUMN     "returned_note" TEXT,
ADD COLUMN     "returned_signature_path" TEXT,
ADD COLUMN     "returned_to_employee_id" INTEGER,
ADD COLUMN     "returned_to_name" VARCHAR(100);

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "loan_accessories" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "asset_loan_attachments" (
    "id" SERIAL NOT NULL,
    "loan_id" INTEGER NOT NULL,
    "phase" "LoanAttachmentPhase" NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_loan_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asset_loan_attachments_loan_id_idx" ON "asset_loan_attachments"("loan_id");

-- CreateIndex
CREATE INDEX "asset_loans_request_group_token_idx" ON "asset_loans"("request_group_token");

-- AddForeignKey
ALTER TABLE "asset_loans" ADD CONSTRAINT "asset_loans_handover_by_employee_id_fkey" FOREIGN KEY ("handover_by_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_loans" ADD CONSTRAINT "asset_loans_handover_to_employee_id_fkey" FOREIGN KEY ("handover_to_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_loans" ADD CONSTRAINT "asset_loans_returned_by_employee_id_fkey" FOREIGN KEY ("returned_by_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_loans" ADD CONSTRAINT "asset_loans_returned_to_employee_id_fkey" FOREIGN KEY ("returned_to_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_loan_attachments" ADD CONSTRAINT "asset_loan_attachments_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "asset_loans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

