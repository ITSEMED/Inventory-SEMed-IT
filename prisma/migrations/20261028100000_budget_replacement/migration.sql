-- วางแผนเปลี่ยนเครื่อง /budget/replacement — สเปก docs/superpowers/specs/2026-10-27-replacement-planner-design.md
-- Asset.purchase_year = ปีที่ซื้อจริง (ค.ศ.) ที่คนกรอก · budget_replacement_items = เครื่องที่ส่งเข้าแผนงบ ผูกกับแถวงบ

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "purchase_year" INTEGER;

-- CreateTable
CREATE TABLE "budget_replacement_items" (
    "id" SERIAL NOT NULL,
    "fiscal_year_be" INTEGER NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "budget_line_id" INTEGER NOT NULL,
    "estimated_price" DECIMAL(12,2) NOT NULL,
    "month" INTEGER NOT NULL,
    "score" INTEGER,
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_by_email" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budget_replacement_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "budget_replacement_items_budget_line_id_idx" ON "budget_replacement_items"("budget_line_id");

-- CreateIndex
CREATE INDEX "budget_replacement_items_asset_id_idx" ON "budget_replacement_items"("asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "budget_replacement_items_fiscal_year_be_asset_id_key" ON "budget_replacement_items"("fiscal_year_be", "asset_id");

-- AddForeignKey
ALTER TABLE "budget_replacement_items" ADD CONSTRAINT "budget_replacement_items_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_replacement_items" ADD CONSTRAINT "budget_replacement_items_budget_line_id_fkey" FOREIGN KEY ("budget_line_id") REFERENCES "budget_lines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

