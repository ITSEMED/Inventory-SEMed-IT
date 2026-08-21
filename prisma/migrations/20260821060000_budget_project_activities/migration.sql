-- CreateEnum
CREATE TYPE "BudgetProjectIssueStatus" AS ENUM ('ongoing', 'closed', 'delayed');

-- CreateEnum
CREATE TYPE "ProjectChangeRequestStatus" AS ENUM ('pending', 'approved', 'rejected');

-- AlterTable
ALTER TABLE "budget_projects" ADD COLUMN     "approved_at" TIMESTAMP(3),
ADD COLUMN     "approved_by_email" VARCHAR(120),
ADD COLUMN     "doc_status" "BudgetDocStatus" NOT NULL DEFAULT 'draft',
ADD COLUMN     "pic_email" VARCHAR(120),
ADD COLUMN     "prepared_at" TIMESTAMP(3),
ADD COLUMN     "prepared_by_email" VARCHAR(120),
ADD COLUMN     "reviewed_at" TIMESTAMP(3),
ADD COLUMN     "reviewed_by_email" VARCHAR(120);

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "project_id" INTEGER;

-- CreateTable
CREATE TABLE "budget_project_activities" (
    "id" SERIAL NOT NULL,
    "project_id" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "detail" TEXT,
    "pic_email" VARCHAR(120),
    "start_date" DATE NOT NULL,
    "target_date" DATE NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budget_project_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_project_weeks" (
    "id" SERIAL NOT NULL,
    "activity_id" INTEGER NOT NULL,
    "slot" INTEGER NOT NULL,
    "done_by_email" VARCHAR(120),
    "done_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budget_project_weeks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_project_issues" (
    "id" SERIAL NOT NULL,
    "project_id" INTEGER NOT NULL,
    "problem" TEXT NOT NULL,
    "countermeasure" TEXT,
    "status" "BudgetProjectIssueStatus" NOT NULL DEFAULT 'ongoing',
    "start_date" DATE,
    "target_date" DATE,
    "responsible_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "budget_project_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_project_change_requests" (
    "id" SERIAL NOT NULL,
    "project_id" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ProjectChangeRequestStatus" NOT NULL DEFAULT 'pending',
    "requested_by_email" VARCHAR(120) NOT NULL,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_by_email" VARCHAR(120),
    "decided_at" TIMESTAMP(3),
    "decision_note" TEXT,

    CONSTRAINT "budget_project_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "budget_project_activities_project_id_idx" ON "budget_project_activities"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "budget_project_weeks_activity_id_slot_key" ON "budget_project_weeks"("activity_id", "slot");

-- CreateIndex
CREATE INDEX "budget_project_issues_project_id_idx" ON "budget_project_issues"("project_id");

-- CreateIndex
CREATE INDEX "budget_project_change_requests_project_id_status_idx" ON "budget_project_change_requests"("project_id", "status");

-- CreateIndex
CREATE INDEX "expenses_project_id_idx" ON "expenses"("project_id");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "budget_projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_project_activities" ADD CONSTRAINT "budget_project_activities_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "budget_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_project_weeks" ADD CONSTRAINT "budget_project_weeks_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "budget_project_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_project_issues" ADD CONSTRAINT "budget_project_issues_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "budget_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_project_change_requests" ADD CONSTRAINT "budget_project_change_requests_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "budget_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

