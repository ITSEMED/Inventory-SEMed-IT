-- AlterTable
ALTER TABLE "stock_items" ADD COLUMN     "barcode" VARCHAR(64),
ADD COLUMN     "variant_label" VARCHAR(60);

-- CreateIndex
CREATE UNIQUE INDEX "stock_items_barcode_key" ON "stock_items"("barcode");
