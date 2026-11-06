-- บันทึกผลซ้อมกู้คืนข้อมูลจริง (หลักฐาน ISO — ไม่มีทางลบผ่านหน้าเว็บ)
CREATE TABLE "backup_restore_drills" (
    "id" SERIAL NOT NULL,
    "drilled_on" DATE NOT NULL,
    "backup_file" VARCHAR(120) NOT NULL,
    "target" VARCHAR(12) NOT NULL,
    "duration_min" INTEGER,
    "checks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "result" VARCHAR(8) NOT NULL,
    "note" TEXT,
    "by_email" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_restore_drills_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "backup_restore_drills_drilled_on_idx" ON "backup_restore_drills"("drilled_on");
