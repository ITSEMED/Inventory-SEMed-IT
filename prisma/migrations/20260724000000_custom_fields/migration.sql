-- Custom fields per asset category
CREATE TYPE "CustomFieldType" AS ENUM ('text', 'number', 'date', 'select');

CREATE TABLE "category_custom_fields" (
  "id" SERIAL PRIMARY KEY,
  "category_id" INTEGER NOT NULL,
  "key" VARCHAR(40) NOT NULL,
  "label" VARCHAR(150) NOT NULL,
  "type" "CustomFieldType" NOT NULL,
  "options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "required" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "category_custom_fields_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "category_custom_fields_key_key" ON "category_custom_fields"("key");
CREATE INDEX "category_custom_fields_category_id_idx" ON "category_custom_fields"("category_id");

ALTER TABLE "assets" ADD COLUMN "custom_data" JSONB;
