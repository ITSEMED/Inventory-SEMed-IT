-- คลังไอเดียปรับปรุงพัฒนาระบบ (ImprovementIdea + IdeaSupporter) — ออกแบบผ่าน /wayfinder
-- (map "Wayfinder: คลังไอเดียพัฒนาระบบ" #29 ปิดครบทุกใบตัดสินใจ T-A..T-I แล้ว)
-- docs/adr/0016-idea-bank-own-table.md อธิบายว่าทำไมได้ตารางของตัวเอง ไม่ใช่ RequestStream ใบที่ 4
--
-- ตารางใหม่ล้วน + คอลัมน์เสริม 1 คอลัมน์ nullable บน budget_projects — ไม่มีความเสี่ยงย้อนหลังกับ
-- ข้อมูล/ตัวเลข KPI ที่มีอยู่แล้ว

-- ── 1) enum สถานะไอเดีย (T-B) ────────────────────────────────────────────────
CREATE TYPE "IdeaStatus" AS ENUM ('new', 'reviewing', 'parked', 'rejected', 'promoted');

-- ── 2) enum ป้ายระบบ (T-G, ตัด nexus ออกระหว่างทำ T-H) ──────────────────────
CREATE TYPE "IdeaSystemTag" AS ENUM ('his', 'crm', 'other');

-- ── 3) ตารางคลังไอเดีย ────────────────────────────────────────────────────
CREATE TABLE "improvement_ideas" (
  "id" SERIAL NOT NULL,
  "idea_no" VARCHAR(30) NOT NULL,
  "track_token" VARCHAR(8),
  "reporter_name" VARCHAR(100) NOT NULL,
  "reporter_employee_id" INTEGER NOT NULL,
  "department_id" INTEGER,
  "system_tag" "IdeaSystemTag" NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT NOT NULL,
  "status" "IdeaStatus" NOT NULL DEFAULT 'new',
  "rejection_reason" TEXT,
  "published" BOOLEAN NOT NULL DEFAULT false,
  "rejected_at" TIMESTAMP(3),
  "promoted_at" TIMESTAMP(3),
  "ip_address" VARCHAR(45),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "improvement_ideas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "improvement_ideas_idea_no_key" ON "improvement_ideas"("idea_no");
CREATE UNIQUE INDEX "improvement_ideas_track_token_key" ON "improvement_ideas"("track_token");
CREATE INDEX "improvement_ideas_status_idx" ON "improvement_ideas"("status");
CREATE INDEX "improvement_ideas_published_idx" ON "improvement_ideas"("published");
CREATE INDEX "improvement_ideas_system_tag_idx" ON "improvement_ideas"("system_tag");
CREATE INDEX "improvement_ideas_deleted_at_idx" ON "improvement_ideas"("deleted_at");
ALTER TABLE "improvement_ideas" ADD CONSTRAINT "improvement_ideas_department_id_fkey"
  FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "improvement_ideas" ADD CONSTRAINT "improvement_ideas_reporter_employee_id_fkey"
  FOREIGN KEY ("reporter_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── 4) ตารางผู้สนับสนุนไอเดีย (T-D) — กันโหวตซ้ำจริงด้วย unique(idea_id, employee_id) ──
CREATE TABLE "idea_supporters" (
  "id" SERIAL NOT NULL,
  "idea_id" INTEGER NOT NULL,
  "employee_id" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "idea_supporters_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "idea_supporters_idea_id_employee_id_key" ON "idea_supporters"("idea_id", "employee_id");
ALTER TABLE "idea_supporters" ADD CONSTRAINT "idea_supporters_idea_id_fkey"
  FOREIGN KEY ("idea_id") REFERENCES "improvement_ideas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "idea_supporters" ADD CONSTRAINT "idea_supporters_employee_id_fkey"
  FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ── 5) ลิงก์ย้อนกลับจากโครงการงบประมาณไปไอเดียต้นกำเนิด (T-F) ───────────────
ALTER TABLE "budget_projects" ADD COLUMN "idea_id" INTEGER;
CREATE UNIQUE INDEX "budget_projects_idea_id_key" ON "budget_projects"("idea_id");
ALTER TABLE "budget_projects" ADD CONSTRAINT "budget_projects_idea_id_fkey"
  FOREIGN KEY ("idea_id") REFERENCES "improvement_ideas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
