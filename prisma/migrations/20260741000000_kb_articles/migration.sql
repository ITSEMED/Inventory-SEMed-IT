-- CreateTable
CREATE TABLE "kb_articles" (
    "id" SERIAL NOT NULL,
    "public_token" VARCHAR(8) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "summary" VARCHAR(300),
    "content_md" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "kb_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kb_attachments" (
    "id" SERIAL NOT NULL,
    "kb_article_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "kind" VARCHAR(30),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kb_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kb_articles_public_token_key" ON "kb_articles"("public_token");

-- CreateIndex
CREATE INDEX "kb_attachments_kb_article_id_idx" ON "kb_attachments"("kb_article_id");

-- AddForeignKey
ALTER TABLE "kb_attachments" ADD CONSTRAINT "kb_attachments_kb_article_id_fkey" FOREIGN KEY ("kb_article_id") REFERENCES "kb_articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
