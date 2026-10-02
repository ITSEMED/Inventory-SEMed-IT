-- RCA เฟส 2: FMEA — ทะเบียนความเสี่ยง (ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม)
CREATE TABLE "fmea_items" (
    "id" SERIAL NOT NULL,
    "system" VARCHAR(150) NOT NULL,
    "failure_mode" VARCHAR(300) NOT NULL,
    "effect" TEXT NOT NULL,
    "cause" TEXT,
    "current_controls" TEXT,
    "severity" INTEGER NOT NULL,
    "occurrence" INTEGER NOT NULL,
    "detection" INTEGER NOT NULL,
    "after_occurrence" INTEGER,
    "after_detection" INTEGER,
    "after_note" TEXT,
    "reassessed_at" TIMESTAMP(3),
    "reassessed_by_email" VARCHAR(120),
    "owner_email" VARCHAR(120) NOT NULL,
    "rca_case_id" INTEGER,
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "fmea_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fmea_items_scores_check" CHECK ("severity" BETWEEN 1 AND 10 AND "occurrence" BETWEEN 1 AND 10 AND "detection" BETWEEN 1 AND 10
      AND ("after_occurrence" IS NULL OR "after_occurrence" BETWEEN 1 AND 10) AND ("after_detection" IS NULL OR "after_detection" BETWEEN 1 AND 10))
);
CREATE INDEX "fmea_items_rca_case_id_idx" ON "fmea_items"("rca_case_id");
CREATE INDEX "fmea_items_system_idx" ON "fmea_items"("system");
ALTER TABLE "fmea_items" ADD CONSTRAINT "fmea_items_rca_case_id_fkey" FOREIGN KEY ("rca_case_id") REFERENCES "rca_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
