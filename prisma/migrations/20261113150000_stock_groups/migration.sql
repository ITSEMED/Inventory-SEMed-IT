-- Stock groups (stock_groups): managed in Settings, separate from asset_categories.
-- Seed: one group per existing asset category (same name, all 17), then link stock_items and
-- stock_count_sessions to the group with the same name as their current category.
CREATE TABLE "stock_groups" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "stock_groups_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "stock_groups_name_key" ON "stock_groups"("name");

INSERT INTO "stock_groups" ("name", "updated_at")
SELECT DISTINCT ON ("name_th") "name_th", CURRENT_TIMESTAMP FROM "asset_categories" ORDER BY "name_th", "code";

ALTER TABLE "stock_items" ADD COLUMN "group_id" INTEGER;
UPDATE "stock_items" si SET "group_id" = g."id"
FROM "asset_categories" c JOIN "stock_groups" g ON g."name" = c."name_th"
WHERE si."category_id" = c."id";
CREATE INDEX "stock_items_group_id_idx" ON "stock_items"("group_id");
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "stock_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- stock count sessions move from category to group
ALTER TABLE "stock_count_sessions" ADD COLUMN "group_id" INTEGER;
UPDATE "stock_count_sessions" s SET "group_id" = g."id"
FROM "asset_categories" c JOIN "stock_groups" g ON g."name" = c."name_th"
WHERE s."category_id" = c."id";
ALTER TABLE "stock_count_sessions" ALTER COLUMN "group_id" SET NOT NULL;
ALTER TABLE "stock_count_sessions" DROP CONSTRAINT "stock_count_sessions_category_id_fkey";
DROP INDEX "stock_count_sessions_category_id_idx";
ALTER TABLE "stock_count_sessions" DROP COLUMN "category_id";
CREATE INDEX "stock_count_sessions_group_id_idx" ON "stock_count_sessions"("group_id");
ALTER TABLE "stock_count_sessions" ADD CONSTRAINT "stock_count_sessions_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "stock_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
