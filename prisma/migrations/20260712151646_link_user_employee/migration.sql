-- AlterTable
ALTER TABLE "app_users" ADD COLUMN     "employee_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "app_users_employee_id_key" ON "app_users"("employee_id");

-- AddForeignKey
ALTER TABLE "app_users" ADD CONSTRAINT "app_users_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

