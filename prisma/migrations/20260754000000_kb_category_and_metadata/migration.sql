-- DropForeignKey
ALTER TABLE "kb_articles" DROP CONSTRAINT "kb_articles_category_id_fkey";

-- DropIndex
DROP INDEX "kb_articles_category_id_idx";

-- AlterTable (kb_articles มี 0 แถวตอนนี้ — article_code ตั้ง NOT NULL ได้ตรงๆ ไม่ต้อง backfill)
ALTER TABLE "kb_articles" DROP COLUMN "category_id",
ADD COLUMN     "article_code" VARCHAR(20) NOT NULL,
ADD COLUMN     "kb_category_id" INTEGER,
ADD COLUMN     "updated_by_email" VARCHAR(120),
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "view_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "kb_categories" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "code" VARCHAR(20),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kb_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kb_categories_code_key" ON "kb_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "kb_articles_article_code_key" ON "kb_articles"("article_code");

-- CreateIndex
CREATE INDEX "kb_articles_kb_category_id_idx" ON "kb_articles"("kb_category_id");

-- AddForeignKey
ALTER TABLE "kb_articles" ADD CONSTRAINT "kb_articles_kb_category_id_fkey" FOREIGN KEY ("kb_category_id") REFERENCES "kb_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
