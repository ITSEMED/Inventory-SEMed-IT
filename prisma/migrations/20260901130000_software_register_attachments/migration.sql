-- CreateTable
CREATE TABLE "software_register_attachments" (
    "id" SERIAL NOT NULL,
    "entry_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "software_register_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "software_register_attachments_entry_id_idx" ON "software_register_attachments"("entry_id");

-- AddForeignKey
ALTER TABLE "software_register_attachments" ADD CONSTRAINT "software_register_attachments_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "software_register_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
