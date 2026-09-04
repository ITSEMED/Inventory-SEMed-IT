-- เฟส 3 ของโมดูลโครงการงบประมาณ: ไฟล์แนบ + ปิดโครงการ/บทเรียน + Milestone/Dependency
-- คอลัมน์/ตารางใหม่ล้วน nullable/default ทั้งหมด ไม่แตะข้อมูลเดิม

-- ปิดโครงการ + บทเรียนที่ได้ (PDCA)
ALTER TABLE "budget_projects" ADD COLUMN "closure_summary" TEXT;
ALTER TABLE "budget_projects" ADD COLUMN "closure_issues" TEXT;
ALTER TABLE "budget_projects" ADD COLUMN "closure_next_step" TEXT;
ALTER TABLE "budget_projects" ADD COLUMN "closed_by_email" VARCHAR(120);
ALTER TABLE "budget_projects" ADD COLUMN "closed_at" TIMESTAMP(3);

-- ไฟล์แนบโครงการ (mirror software_register_attachments)
CREATE TABLE "budget_project_attachments" (
    "id" SERIAL PRIMARY KEY,
    "project_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "budget_project_attachments_project_id_idx" ON "budget_project_attachments"("project_id");
ALTER TABLE "budget_project_attachments"
  ADD CONSTRAINT "budget_project_attachments_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "budget_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Milestone + Dependency (เตือนอย่างเดียว ไม่ขยับวันอัตโนมัติ)
ALTER TABLE "budget_project_activities" ADD COLUMN "is_milestone" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "budget_project_activities" ADD COLUMN "depends_on_activity_id" INTEGER;
CREATE INDEX "budget_project_activities_depends_on_activity_id_idx" ON "budget_project_activities"("depends_on_activity_id");
ALTER TABLE "budget_project_activities"
  ADD CONSTRAINT "budget_project_activities_depends_on_activity_id_fkey"
  FOREIGN KEY ("depends_on_activity_id") REFERENCES "budget_project_activities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
