-- CreateEnum
CREATE TYPE "ProcurementStatus" AS ENUM ('requested', 'verified', 'approved', 'ordered', 'received', 'issued', 'rejected', 'cancelled');

-- CreateTable
CREATE TABLE "procurement_requests" (
    "id" SERIAL NOT NULL,
    "request_no" VARCHAR(30) NOT NULL,
    "track_token" VARCHAR(8),
    "source" VARCHAR(10) NOT NULL DEFAULT 'internal',
    "reporter_name" VARCHAR(100) NOT NULL,
    "reporter_phone" VARCHAR(30),
    "department_id" INTEGER,
    "item_description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "category_id" INTEGER,
    "reason" TEXT,
    "priority" "RequestPriority" NOT NULL DEFAULT 'medium',
    "attachments" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "old_asset_id" INTEGER,
    "status" "ProcurementStatus" NOT NULL DEFAULT 'requested',
    "verified_by_email" VARCHAR(120),
    "verified_at" TIMESTAMP(3),
    "verify_note" TEXT,
    "approved_by_email" VARCHAR(120),
    "approved_at" TIMESTAMP(3),
    "approve_note" TEXT,
    "po_number" VARCHAR(50),
    "vendor_name" VARCHAR(200),
    "ordered_at" TIMESTAMP(3),
    "created_stock_item_id" INTEGER,
    "created_asset_id" INTEGER,
    "resolution_note" TEXT,
    "closed_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "ip_address" VARCHAR(45),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "procurement_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "procurement_requests_request_no_key" ON "procurement_requests"("request_no");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_requests_track_token_key" ON "procurement_requests"("track_token");

-- CreateIndex
CREATE INDEX "procurement_requests_status_idx" ON "procurement_requests"("status");

-- CreateIndex
CREATE INDEX "procurement_requests_created_at_idx" ON "procurement_requests"("created_at");

-- CreateIndex
CREATE INDEX "procurement_requests_ip_address_idx" ON "procurement_requests"("ip_address");

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_old_asset_id_fkey" FOREIGN KEY ("old_asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
