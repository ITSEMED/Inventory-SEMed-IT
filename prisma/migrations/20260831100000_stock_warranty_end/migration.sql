-- AlterTable
ALTER TABLE "stock_items" ADD COLUMN     "warranty_end" DATE;

-- AlterTable
ALTER TABLE "stock_transactions" ADD COLUMN     "warranty_end" DATE;
