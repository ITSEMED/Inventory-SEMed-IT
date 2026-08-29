-- CreateEnum
CREATE TYPE "PmCheckSource" AS ENUM ('auto', 'manual');

-- AlterTable
ALTER TABLE "pm_checklist_items" ADD COLUMN     "rule_key" VARCHAR(50),
ADD COLUMN     "manual_override" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "pm_checklist_item_events" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "source" "PmCheckSource" NOT NULL,
    "checked" BOOLEAN NOT NULL,
    "actor_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pm_checklist_item_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pm_checklist_item_events_item_id_idx" ON "pm_checklist_item_events"("item_id");

-- AddForeignKey
ALTER TABLE "pm_checklist_item_events" ADD CONSTRAINT "pm_checklist_item_events_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "pm_checklist_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
