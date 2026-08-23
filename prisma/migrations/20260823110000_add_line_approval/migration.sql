-- เตรียมระบบอนุมัติผ่าน LINE (Messaging API) — หัวหน้าแผนก/กรรมการผู้จัดการกดอนุมัติ/ไม่อนุมัติผ่านปุ่มใน
-- LINE แทนการเปิดลิงก์เฉพาะกิจในเบราว์เซอร์ ยังไม่มี Channel Secret/Access Token จริง (ผู้ใช้จะเอามาให้
-- ทีหลัง) — ไฟล์นี้แค่เตรียมโครงสร้างข้อมูล ระบบจะนิ่งเงียบ (ไม่ส่ง LINE) จนกว่าจะตั้งค่าใน /settings

-- AlterEnum
ALTER TYPE "NotifyChannel" ADD VALUE 'line';

-- AlterTable
ALTER TABLE "app_users" ADD COLUMN     "line_user_id" VARCHAR(50);

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "line_user_id" VARCHAR(50);

-- CreateTable
CREATE TABLE "line_link_codes" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(6) NOT NULL,
    "employee_id" INTEGER,
    "app_user_id" INTEGER,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "line_link_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "line_link_codes_code_key" ON "line_link_codes"("code");

-- CreateIndex
CREATE INDEX "line_link_codes_expires_at_idx" ON "line_link_codes"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "app_users_line_user_id_key" ON "app_users"("line_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_line_user_id_key" ON "employees"("line_user_id");

-- AddForeignKey
ALTER TABLE "line_link_codes" ADD CONSTRAINT "line_link_codes_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "line_link_codes" ADD CONSTRAINT "line_link_codes_app_user_id_fkey" FOREIGN KEY ("app_user_id") REFERENCES "app_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
