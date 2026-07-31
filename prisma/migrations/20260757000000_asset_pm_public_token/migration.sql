-- AlterTable
ALTER TABLE "assets" ADD COLUMN "pm_public_token" VARCHAR(8);

-- CreateIndex
CREATE UNIQUE INDEX "assets_pm_public_token_key" ON "assets"("pm_public_token");
