-- AlterTable
ALTER TABLE "procurement_requests" ADD COLUMN     "requester_employee_id" INTEGER;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_requester_employee_id_fkey" FOREIGN KEY ("requester_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
