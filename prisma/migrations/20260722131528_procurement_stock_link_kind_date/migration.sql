-- AlterTable
ALTER TABLE "procurement_requests" ADD COLUMN     "needed_by_date" DATE,
ADD COLUMN     "request_kind" VARCHAR(20) NOT NULL DEFAULT 'new',
ADD COLUMN     "stock_item_id" INTEGER;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
