-- wayfinder ticket #13 (โมดูลงบประมาณ IT — เอกสารการเงินหลังอนุมัติ ทำอะไรได้บ้าง)
--
-- 1) BudgetPlan: เพิ่ม preparedByEmail/preparedAt/reviewedByEmail/reviewedAt ให้ครบ 4 ขั้น
--    เหมือน BudgetProject (เดิมมีแค่ approvedByEmail/At คู่เดียว)
-- 2) Expense/BudgetLine: เพิ่ม deletedAt สำหรับ soft delete เข้าถังขยะ (เดิม hard delete ถาวร)
-- 3) budget_plan_change_requests: ตารางใหม่มิเรอร์ budget_project_change_requests
--
-- ทุกคอลัมน์ nullable ทั้งหมด ไม่มี backfill ที่จำเป็น ไม่กระทบข้อมูลเดิม

ALTER TABLE "budget_plans" ADD COLUMN "prepared_by_email" VARCHAR(120);
ALTER TABLE "budget_plans" ADD COLUMN "prepared_at" TIMESTAMP(3);
ALTER TABLE "budget_plans" ADD COLUMN "reviewed_by_email" VARCHAR(120);
ALTER TABLE "budget_plans" ADD COLUMN "reviewed_at" TIMESTAMP(3);

ALTER TABLE "expenses" ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "budget_lines" ADD COLUMN "deleted_at" TIMESTAMP(3);

CREATE TABLE "budget_plan_change_requests" (
    "id" SERIAL NOT NULL,
    "plan_id" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ProjectChangeRequestStatus" NOT NULL DEFAULT 'pending',
    "requested_by_email" VARCHAR(120) NOT NULL,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_email" VARCHAR(120),
    "decided_at" TIMESTAMP(3),
    "decision_note" TEXT,

    CONSTRAINT "budget_plan_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "budget_plan_change_requests_plan_id_status_idx" ON "budget_plan_change_requests"("plan_id", "status");

ALTER TABLE "budget_plan_change_requests" ADD CONSTRAINT "budget_plan_change_requests_plan_id_fkey"
    FOREIGN KEY ("plan_id") REFERENCES "budget_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
