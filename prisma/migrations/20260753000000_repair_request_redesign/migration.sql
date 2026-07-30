-- AlterTable
ALTER TABLE "app_users" ADD COLUMN     "level" VARCHAR(30),
ADD COLUMN     "team" VARCHAR(100);

-- AlterTable
ALTER TABLE "repair_comments" ADD COLUMN     "internal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "repair_request_id" INTEGER,
ALTER COLUMN "repair_ticket_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "repair_requests" ADD COLUMN     "responded_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "stock_transactions" ADD COLUMN     "repair_ticket_id" INTEGER;

-- CreateIndex
CREATE INDEX "repair_comments_repair_request_id_idx" ON "repair_comments"("repair_request_id");

-- CreateIndex
CREATE INDEX "stock_transactions_repair_ticket_id_idx" ON "stock_transactions"("repair_ticket_id");

-- AddForeignKey
ALTER TABLE "repair_comments" ADD CONSTRAINT "repair_comments_repair_request_id_fkey" FOREIGN KEY ("repair_request_id") REFERENCES "repair_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_repair_ticket_id_fkey" FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
