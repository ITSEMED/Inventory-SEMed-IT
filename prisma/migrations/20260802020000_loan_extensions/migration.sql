-- ประวัติการต่ออายุการยืม — additive ล้วน ไม่แตะตารางเดิม
--
-- (drift เดิมที่ `migrate diff` พ่นมาด้วย — DROP INDEX repair_requests_deleted_at_idx
--  และ ALTER ups_batteries.installed_date SET DEFAULT — จงใจไม่รวม ดูเหตุผลใน 20260802000000_alert_acks)

-- CreateTable
CREATE TABLE "loan_extensions" (
    "id" SERIAL NOT NULL,
    "loan_id" INTEGER NOT NULL,
    "previous_end" DATE NOT NULL,
    "new_end" DATE NOT NULL,
    "reason" VARCHAR(300) NOT NULL,
    "extended_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "loan_extensions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "loan_extensions_loan_id_idx" ON "loan_extensions"("loan_id");

-- AddForeignKey
ALTER TABLE "loan_extensions" ADD CONSTRAINT "loan_extensions_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "asset_loans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
