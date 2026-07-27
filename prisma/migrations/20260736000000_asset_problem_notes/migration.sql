-- CreateTable
CREATE TABLE "asset_problem_notes" (
    "id" SERIAL NOT NULL,
    "asset_id" INTEGER NOT NULL,
    "root_cause" TEXT NOT NULL,
    "permanent_fix" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "recorded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_problem_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "asset_problem_notes_asset_id_idx" ON "asset_problem_notes"("asset_id");

-- AddForeignKey
ALTER TABLE "asset_problem_notes" ADD CONSTRAINT "asset_problem_notes_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
