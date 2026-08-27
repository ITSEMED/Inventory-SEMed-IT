-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "color" VARCHAR(30),
ADD COLUMN     "label_attached" BOOLEAN NOT NULL DEFAULT false;
