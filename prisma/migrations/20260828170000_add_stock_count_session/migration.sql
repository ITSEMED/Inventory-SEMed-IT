-- CreateEnum
CREATE TYPE "StockCountStatus" AS ENUM ('open', 'closed');

-- CreateTable
CREATE TABLE "stock_count_sessions" (
    "id" SERIAL NOT NULL,
    "category_id" INTEGER NOT NULL,
    "status" "StockCountStatus" NOT NULL DEFAULT 'open',
    "opened_by_email" TEXT,
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_by_email" TEXT,
    "closed_at" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "stock_count_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_lines" (
    "id" SERIAL NOT NULL,
    "session_id" INTEGER NOT NULL,
    "stock_item_id" INTEGER NOT NULL,
    "system_on_hand" INTEGER NOT NULL,
    "counted_qty" INTEGER NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "counted_by_email" TEXT,
    "counted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_by_email" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "adjust_txn_id" INTEGER,

    CONSTRAINT "stock_count_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_lines_adjust_txn_id_key" ON "stock_count_lines"("adjust_txn_id");

-- CreateIndex
CREATE INDEX "stock_count_sessions_category_id_idx" ON "stock_count_sessions"("category_id");

-- CreateIndex
CREATE INDEX "stock_count_sessions_status_idx" ON "stock_count_sessions"("status");

-- CreateIndex
CREATE INDEX "stock_count_lines_session_id_idx" ON "stock_count_lines"("session_id");

-- CreateIndex
CREATE INDEX "stock_count_lines_stock_item_id_idx" ON "stock_count_lines"("stock_item_id");

-- AddForeignKey
ALTER TABLE "stock_count_sessions" ADD CONSTRAINT "stock_count_sessions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "stock_count_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_stock_item_id_fkey" FOREIGN KEY ("stock_item_id") REFERENCES "stock_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_adjust_txn_id_fkey" FOREIGN KEY ("adjust_txn_id") REFERENCES "stock_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
