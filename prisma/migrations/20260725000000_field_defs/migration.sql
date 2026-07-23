CREATE TABLE "category_field_defs" (
  "id" SERIAL PRIMARY KEY,
  "category_id" INTEGER NOT NULL,
  "field_key" VARCHAR(40) NOT NULL,
  "label_override" VARCHAR(150),
  "visible" BOOLEAN NOT NULL DEFAULT true,
  "required" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "category_field_defs_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "asset_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "category_field_defs_category_id_field_key_key" ON "category_field_defs"("category_id", "field_key");
CREATE INDEX "category_field_defs_category_id_idx" ON "category_field_defs"("category_id");
