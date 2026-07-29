-- CreateEnum
CREATE TYPE "LeaveType" AS ENUM ('annual', 'personal', 'sick', 'other');

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "clip_path" TEXT;

-- CreateTable
CREATE TABLE "performance_skills" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "performance_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_skill_levels" (
    "id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "skill_id" INTEGER NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_skill_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_entries" (
    "id" SERIAL NOT NULL,
    "employee_id" INTEGER NOT NULL,
    "type" "LeaveType" NOT NULL,
    "date" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "note" VARCHAR(200),
    "planned" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "performance_skills_key_key" ON "performance_skills"("key");

-- CreateIndex
CREATE INDEX "employee_skill_levels_skill_id_idx" ON "employee_skill_levels"("skill_id");

-- CreateIndex
CREATE UNIQUE INDEX "employee_skill_levels_employee_id_skill_id_key" ON "employee_skill_levels"("employee_id", "skill_id");

-- CreateIndex
CREATE INDEX "leave_entries_employee_id_idx" ON "leave_entries"("employee_id");

-- AddForeignKey
ALTER TABLE "employee_skill_levels" ADD CONSTRAINT "employee_skill_levels_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_skill_levels" ADD CONSTRAINT "employee_skill_levels_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "performance_skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_entries" ADD CONSTRAINT "leave_entries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
