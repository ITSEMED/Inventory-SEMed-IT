-- ทะเบียน PR ถึงฝ่ายจัดซื้อ (ADR 0027) — ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม
CREATE TABLE "purchase_requisitions" (
    "id" SERIAL NOT NULL,
    "pr_no" VARCHAR(60),
    "request_date" DATE NOT NULL,
    "kind" VARCHAR(10) NOT NULL DEFAULT 'goods',
    "category_id" INTEGER NOT NULL,
    "fiscal_year_be" INTEGER NOT NULL,
    "note" TEXT,
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),
    CONSTRAINT "purchase_requisitions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "purchase_requisition_items" (
    "id" SERIAL NOT NULL,
    "requisition_id" INTEGER NOT NULL,
    "line_no" INTEGER NOT NULL,
    "item_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit" VARCHAR(30),
    "received_qty" INTEGER NOT NULL DEFAULT 0,
    "rejected_qty" INTEGER NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(12,2),
    "received_date" DATE,
    "po_no" VARCHAR(60),
    "reject_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "purchase_requisition_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "purchase_requisitions_fiscal_year_be_idx" ON "purchase_requisitions"("fiscal_year_be");
CREATE INDEX "purchase_requisitions_category_id_idx" ON "purchase_requisitions"("category_id");
CREATE INDEX "purchase_requisition_items_received_date_idx" ON "purchase_requisition_items"("received_date");
CREATE UNIQUE INDEX "purchase_requisition_items_requisition_id_line_no_key" ON "purchase_requisition_items"("requisition_id", "line_no");

ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "purchase_requisitions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "budget_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_requisition_items" ADD CONSTRAINT "purchase_requisition_items_requisition_id_fkey" FOREIGN KEY ("requisition_id") REFERENCES "purchase_requisitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
