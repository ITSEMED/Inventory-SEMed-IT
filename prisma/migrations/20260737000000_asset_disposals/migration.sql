-- CreateEnum
CREATE TYPE "WipeMethod" AS ENUM ('clear', 'purge', 'destroy', 'na');

-- CreateTable
CREATE TABLE "asset_disposals" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "wipe_method" "WipeMethod" NOT NULL,
    "destination" VARCHAR(200),
    "performed_by_email" VARCHAR(120),
    "verified_by_email" VARCHAR(120),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_disposals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asset_disposals_asset_id_idx" ON "asset_disposals"("asset_id");

-- AddForeignKey
ALTER TABLE "asset_disposals" ADD CONSTRAINT "asset_disposals_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
