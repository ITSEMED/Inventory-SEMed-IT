-- เครื่องมือเปรียบเทียบราคา — ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม
CREATE TYPE "PriceVatMode" AS ENUM ('exclusive', 'inclusive', 'none');

CREATE TABLE "price_comparisons" (
    "id" SERIAL NOT NULL,
    "compare_no" VARCHAR(20) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "note" TEXT,
    "weight_price" INTEGER NOT NULL DEFAULT 50,
    "weight_delivery" INTEGER NOT NULL DEFAULT 15,
    "weight_warranty" INTEGER NOT NULL DEFAULT 15,
    "weight_quality" INTEGER NOT NULL DEFAULT 20,
    "selected_quote_id" INTEGER,
    "selection_reason" TEXT,
    "selected_by_email" VARCHAR(120),
    "selected_at" TIMESTAMP(3),
    "score_snapshot" JSONB,
    "created_by_email" VARCHAR(120),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "price_comparisons_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "price_comparison_items" (
    "id" SERIAL NOT NULL,
    "comparison_id" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "description" VARCHAR(300) NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unit" VARCHAR(30),
    "ref_unit_price" DECIMAL(12,2),
    "ref_note" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "price_comparison_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "price_quotes" (
    "id" SERIAL NOT NULL,
    "comparison_id" INTEGER NOT NULL,
    "vendor_name" VARCHAR(200) NOT NULL,
    "quote_no" VARCHAR(60),
    "quote_date" DATE,
    "vat_mode" "PriceVatMode" NOT NULL DEFAULT 'exclusive',
    "vat_rate" DECIMAL(5,2) NOT NULL DEFAULT 7,
    "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "other_charges" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "net_override" DECIMAL(12,2),
    "delivery_days" INTEGER,
    "warranty_months" INTEGER,
    "payment_terms" VARCHAR(200),
    "valid_until" DATE,
    "quality_score" INTEGER,
    "note" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "price_quotes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "price_quote_lines" (
    "id" SERIAL NOT NULL,
    "quote_id" INTEGER NOT NULL,
    "item_id" INTEGER NOT NULL,
    "unit_price" DECIMAL(12,2),
    "not_offered" BOOLEAN NOT NULL DEFAULT false,
    "offered_model" VARCHAR(200),

    CONSTRAINT "price_quote_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "price_quote_attachments" (
    "id" SERIAL NOT NULL,
    "quote_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_quote_attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "price_comparisons_compare_no_key" ON "price_comparisons"("compare_no");
CREATE INDEX "price_comparisons_deleted_at_idx" ON "price_comparisons"("deleted_at");
CREATE INDEX "price_comparisons_created_at_idx" ON "price_comparisons"("created_at");
CREATE INDEX "price_comparison_items_comparison_id_idx" ON "price_comparison_items"("comparison_id");
CREATE INDEX "price_quotes_comparison_id_idx" ON "price_quotes"("comparison_id");
CREATE UNIQUE INDEX "price_quote_lines_quote_id_item_id_key" ON "price_quote_lines"("quote_id", "item_id");
CREATE INDEX "price_quote_lines_item_id_idx" ON "price_quote_lines"("item_id");
CREATE INDEX "price_quote_attachments_quote_id_idx" ON "price_quote_attachments"("quote_id");

ALTER TABLE "price_comparison_items" ADD CONSTRAINT "price_comparison_items_comparison_id_fkey" FOREIGN KEY ("comparison_id") REFERENCES "price_comparisons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "price_quotes" ADD CONSTRAINT "price_quotes_comparison_id_fkey" FOREIGN KEY ("comparison_id") REFERENCES "price_comparisons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "price_quote_lines" ADD CONSTRAINT "price_quote_lines_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "price_quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "price_quote_lines" ADD CONSTRAINT "price_quote_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "price_comparison_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "price_quote_attachments" ADD CONSTRAINT "price_quote_attachments_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "price_quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- สิทธิ์โมดูลใหม่ pricecompare (ADR 0021): บทบาท staff ได้ ดู/เพิ่ม/แก้ไข/ลบ · viewer ไม่ได้ (ผู้บริหารรับใบพิมพ์ ไม่ได้เข้าเครื่องมือนี้)
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, c.cap FROM "roles" r, (VALUES
    ('pricecompare:view'),('pricecompare:create'),('pricecompare:update'),('pricecompare:delete')
) AS c(cap)
WHERE r.key = 'staff'
ON CONFLICT DO NOTHING;
