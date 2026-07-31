-- AlterTable
ALTER TABLE "kb_articles" ADD COLUMN     "helpful_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "not_helpful_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "kb_tags" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(50) NOT NULL,

    CONSTRAINT "kb_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_article_tags" (
    "kb_article_id" INTEGER NOT NULL,
    "kb_tag_id" INTEGER NOT NULL,

    CONSTRAINT "kb_article_tags_pkey" PRIMARY KEY ("kb_article_id","kb_tag_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kb_tags_name_key" ON "kb_tags"("name");

-- AddForeignKey
ALTER TABLE "kb_article_tags" ADD CONSTRAINT "kb_article_tags_kb_article_id_fkey" FOREIGN KEY ("kb_article_id") REFERENCES "kb_articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kb_article_tags" ADD CONSTRAINT "kb_article_tags_kb_tag_id_fkey" FOREIGN KEY ("kb_tag_id") REFERENCES "kb_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;
