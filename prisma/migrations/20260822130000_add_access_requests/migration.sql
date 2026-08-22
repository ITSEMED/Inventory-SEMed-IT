-- ระบบขอ/ยกเลิกสิทธิ์ใช้งานระบบสารสนเทศ (FM-IT-01 ขอสิทธิ์ / FM-IT-10 ยกเลิกสิทธิ์)
-- DDL ส่วนนี้สร้างจาก `prisma migrate diff --from-schema-datasource --to-schema-datamodel --script`
-- เทียบกับ prod DB จริง ไม่ได้เขียนมือ — seed ด้านล่างเขียนมือเพิ่มให้ใช้งานได้ทันทีหลัง deploy

-- CreateEnum
CREATE TYPE "AccessRequestKind" AS ENUM ('grant', 'revoke');

-- CreateEnum
CREATE TYPE "AccessRequestStatus" AS ENUM ('draft', 'pending', 'rejected', 'approved', 'provisioning', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "AccessApproverKind" AS ENUM ('department_head', 'capability', 'app_user', 'employee');

-- CreateEnum
CREATE TYPE "AccessStepMode" AS ENUM ('approve_reject', 'sign_only');

-- CreateEnum
CREATE TYPE "AccessStepDecision" AS ENUM ('pending', 'approved', 'rejected');

-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "head_employee_id" INTEGER;

-- CreateTable
CREATE TABLE "access_system_options" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name_th" VARCHAR(120) NOT NULL,
    "is_other" BOOLEAN NOT NULL DEFAULT false,
    "for_grant" BOOLEAN NOT NULL DEFAULT true,
    "for_revoke" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_system_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_approval_templates" (
    "id" SERIAL NOT NULL,
    "kind" "AccessRequestKind" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_email" VARCHAR(120),

    CONSTRAINT "access_approval_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_approval_template_steps" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "step_no" INTEGER NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "approver_kind" "AccessApproverKind" NOT NULL,
    "capability" VARCHAR(60),
    "app_user_id" INTEGER,
    "employee_id" INTEGER,
    "printed_name" VARCHAR(120),
    "printed_title" VARCHAR(120),
    "mode" "AccessStepMode" NOT NULL DEFAULT 'approve_reject',
    "allow_magic_link" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "access_approval_template_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_provision_task_templates" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "kind" "AccessRequestKind" NOT NULL,
    "writes_back_to" VARCHAR(40),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "access_provision_task_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_bundles" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "position_id" INTEGER,
    "department_id" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_bundles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_bundle_items" (
    "id" SERIAL NOT NULL,
    "bundle_id" INTEGER NOT NULL,
    "system_option_id" INTEGER NOT NULL,

    CONSTRAINT "access_bundle_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_requests" (
    "id" SERIAL NOT NULL,
    "request_no" VARCHAR(30) NOT NULL,
    "kind" "AccessRequestKind" NOT NULL,
    "track_token" VARCHAR(8),
    "source" VARCHAR(10) NOT NULL DEFAULT 'internal',
    "status" "AccessRequestStatus" NOT NULL DEFAULT 'pending',
    "employee_id" INTEGER,
    "title_prefix" VARCHAR(20),
    "first_name" VARCHAR(60) NOT NULL,
    "last_name" VARCHAR(60) NOT NULL,
    "employee_code" VARCHAR(20),
    "job_title" VARCHAR(120),
    "department_id" INTEGER,
    "department_name" VARCHAR(100),
    "national_id_enc" TEXT,
    "national_id_last4" VARCHAR(4),
    "supervisor_employee_id" INTEGER,
    "other_system_text" VARCHAR(200),
    "reason" TEXT,
    "revokes_request_id" INTEGER,
    "resubmitted_from_id" INTEGER,
    "outcome_approved" BOOLEAN,
    "outcome_reason" TEXT,
    "notice_to_name" VARCHAR(120),
    "notice_issued_at" TIMESTAMP(3),
    "notice_issued_by_email" VARCHAR(120),
    "acknowledged_at" TIMESTAMP(3),
    "template_version" INTEGER,
    "submitted_at" TIMESTAMP(3),
    "decided_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "ip_address" VARCHAR(45),
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "access_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_request_systems" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "system_option_id" INTEGER NOT NULL,
    "label_snapshot" VARCHAR(120) NOT NULL,

    CONSTRAINT "access_request_systems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_request_accounts" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "line_no" INTEGER NOT NULL DEFAULT 1,
    "phase" VARCHAR(10) NOT NULL DEFAULT 'requested',
    "system_label" VARCHAR(120),
    "username" VARCHAR(120) NOT NULL,
    "password_enc" TEXT,
    "must_change_on_first_login" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_request_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_request_steps" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "step_no" INTEGER NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "approver_kind" "AccessApproverKind" NOT NULL,
    "capability" VARCHAR(60),
    "app_user_id" INTEGER,
    "employee_id" INTEGER,
    "printed_name" VARCHAR(120),
    "printed_title" VARCHAR(120),
    "mode" "AccessStepMode" NOT NULL DEFAULT 'approve_reject',
    "allow_magic_link" BOOLEAN NOT NULL DEFAULT false,
    "decision" "AccessStepDecision" NOT NULL DEFAULT 'pending',
    "decided_by_email" VARCHAR(120),
    "decided_by_employee_id" INTEGER,
    "decided_by_name" VARCHAR(120),
    "decided_by_title" VARCHAR(120),
    "decided_at" TIMESTAMP(3),
    "note" TEXT,
    "decided_via" VARCHAR(10),
    "decided_ip" VARCHAR(45),
    "decided_user_agent" VARCHAR(255),
    "token_id" INTEGER,

    CONSTRAINT "access_request_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_approval_tokens" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "step_id" INTEGER NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "first_viewed_at" TIMESTAMP(3),
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "issued_by_email" VARCHAR(120),
    "issued_to_name" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_approval_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_provision_tasks" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "writes_back_to" VARCHAR(40),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "done_at" TIMESTAMP(3),
    "done_by_email" VARCHAR(120),
    "note" TEXT,

    CONSTRAINT "access_provision_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "access_system_options_code_key" ON "access_system_options"("code");

-- CreateIndex
CREATE UNIQUE INDEX "access_approval_templates_kind_key" ON "access_approval_templates"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "access_approval_template_steps_template_id_step_no_key" ON "access_approval_template_steps"("template_id", "step_no");

-- CreateIndex
CREATE UNIQUE INDEX "access_provision_task_templates_code_key" ON "access_provision_task_templates"("code");

-- CreateIndex
CREATE UNIQUE INDEX "access_bundle_items_bundle_id_system_option_id_key" ON "access_bundle_items"("bundle_id", "system_option_id");

-- CreateIndex
CREATE UNIQUE INDEX "access_requests_request_no_key" ON "access_requests"("request_no");

-- CreateIndex
CREATE UNIQUE INDEX "access_requests_track_token_key" ON "access_requests"("track_token");

-- CreateIndex
CREATE INDEX "access_requests_status_idx" ON "access_requests"("status");

-- CreateIndex
CREATE INDEX "access_requests_kind_status_idx" ON "access_requests"("kind", "status");

-- CreateIndex
CREATE INDEX "access_requests_created_at_idx" ON "access_requests"("created_at");

-- CreateIndex
CREATE INDEX "access_requests_deleted_at_idx" ON "access_requests"("deleted_at");

-- CreateIndex
CREATE INDEX "access_requests_ip_address_idx" ON "access_requests"("ip_address");

-- CreateIndex
CREATE UNIQUE INDEX "access_request_systems_request_id_system_option_id_key" ON "access_request_systems"("request_id", "system_option_id");

-- CreateIndex
CREATE UNIQUE INDEX "access_request_accounts_request_id_phase_line_no_key" ON "access_request_accounts"("request_id", "phase", "line_no");

-- CreateIndex
CREATE INDEX "access_request_steps_decision_idx" ON "access_request_steps"("decision");

-- CreateIndex
CREATE UNIQUE INDEX "access_request_steps_request_id_step_no_key" ON "access_request_steps"("request_id", "step_no");

-- CreateIndex
CREATE UNIQUE INDEX "access_approval_tokens_token_hash_key" ON "access_approval_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "access_approval_tokens_step_id_idx" ON "access_approval_tokens"("step_id");

-- CreateIndex
CREATE INDEX "access_approval_tokens_expires_at_idx" ON "access_approval_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "access_provision_tasks_request_id_code_key" ON "access_provision_tasks"("request_id", "code");

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_head_employee_id_fkey" FOREIGN KEY ("head_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_approval_template_steps" ADD CONSTRAINT "access_approval_template_steps_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "access_approval_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_bundles" ADD CONSTRAINT "access_bundles_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_bundles" ADD CONSTRAINT "access_bundles_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_bundle_items" ADD CONSTRAINT "access_bundle_items_bundle_id_fkey" FOREIGN KEY ("bundle_id") REFERENCES "access_bundles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_bundle_items" ADD CONSTRAINT "access_bundle_items_system_option_id_fkey" FOREIGN KEY ("system_option_id") REFERENCES "access_system_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_supervisor_employee_id_fkey" FOREIGN KEY ("supervisor_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_requests" ADD CONSTRAINT "access_requests_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_request_systems" ADD CONSTRAINT "access_request_systems_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_request_systems" ADD CONSTRAINT "access_request_systems_system_option_id_fkey" FOREIGN KEY ("system_option_id") REFERENCES "access_system_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_request_accounts" ADD CONSTRAINT "access_request_accounts_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_request_steps" ADD CONSTRAINT "access_request_steps_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_request_steps" ADD CONSTRAINT "access_request_steps_decided_by_employee_id_fkey" FOREIGN KEY ("decided_by_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_approval_tokens" ADD CONSTRAINT "access_approval_tokens_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_approval_tokens" ADD CONSTRAINT "access_approval_tokens_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "access_request_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_provision_tasks" ADD CONSTRAINT "access_provision_tasks_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "access_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ═══════════════════════════════════════════════════════════════════════════
-- SEED — เขียนมือ ให้ใช้งานได้ทันทีหลัง deploy โดยไม่ต้องมีใครไปตั้งค่าก่อน
-- ทุกคำสั่งเป็น idempotent (ON CONFLICT DO NOTHING) รันซ้ำได้ปลอดภัย
-- ═══════════════════════════════════════════════════════════════════════════

-- ระบบที่ขอ/ยกเลิกสิทธิ์ได้ (checkbox บนกระดาษ + งานจริงที่ทำทุกครั้ง)
INSERT INTO "access_system_options" ("code", "name_th", "is_other", "for_grant", "for_revoke", "sort_order")
VALUES
    ('cloud_storage', 'Cloud Server file storage', false, true, true, 1),
    ('nas', 'Network Attached Storage (NAS)', false, true, true, 2),
    ('m365', 'อีเมล Microsoft 365', false, true, true, 3),
    ('zkteco', 'ลายนิ้วมือเครื่องสแกน ZKTeco', false, true, true, 4),
    ('other', 'อื่นๆ', true, true, true, 99)
ON CONFLICT ("code") DO NOTHING;

-- สายอนุมัติ: ขอสิทธิ์ (FM-IT-01) — IT → หัวหน้า → HR → กรรมการผู้จัดการ (ตกลงกับผู้ใช้แล้ว)
WITH t AS (
    INSERT INTO "access_approval_templates" ("kind", "version", "updated_at")
    VALUES ('grant', 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("kind") DO NOTHING
    RETURNING "id"
)
INSERT INTO "access_approval_template_steps"
    ("template_id", "step_no", "label", "approver_kind", "capability", "printed_name", "printed_title", "mode", "allow_magic_link")
SELECT t."id", s.step_no, s.label, s.approver_kind::"AccessApproverKind", s.capability, s.printed_name, s.printed_title, s.mode::"AccessStepMode", s.allow_magic_link
FROM t, (VALUES
    (1, 'แผนกเทคโนโลยีสารสนเทศ ผู้ตรวจสอบ', 'capability', 'access:approve:it', NULL, NULL, 'approve_reject', false),
    (2, 'ผู้บังคับบัญชา / ผู้ตรวจสอบ', 'department_head', NULL, NULL, NULL, 'approve_reject', true),
    (3, 'แผนกทรัพยากรบุคคลและธุรการ ผู้ตรวจสอบ', 'capability', 'access:approve:hr', NULL, NULL, 'approve_reject', false),
    (4, 'กรรมการผู้จัดการ ผู้อนุมัติ', 'app_user', NULL, 'นายพันธุ์สิทธิ์ ชลิบทอง', 'กรรมการผู้จัดการ ผู้อนุมัติ', 'approve_reject', true)
) AS s(step_no, label, approver_kind, capability, printed_name, printed_title, mode, allow_magic_link)
WHERE t."id" IS NOT NULL
ON CONFLICT ("template_id", "step_no") DO NOTHING;

-- สายอนุมัติ: ยกเลิกสิทธิ์ (FM-IT-10) — หัวหน้างาน → ฝ่ายบุคคลฯ → แผนกเทคโนโลยีสารสนเทศ (เซ็น = อนุมัติ ไม่มีช่องไม่อนุมัติ)
WITH t AS (
    INSERT INTO "access_approval_templates" ("kind", "version", "updated_at")
    VALUES ('revoke', 1, CURRENT_TIMESTAMP)
    ON CONFLICT ("kind") DO NOTHING
    RETURNING "id"
)
INSERT INTO "access_approval_template_steps"
    ("template_id", "step_no", "label", "approver_kind", "capability", "mode", "allow_magic_link")
SELECT t."id", s.step_no, s.label, s.approver_kind::"AccessApproverKind", s.capability, s.mode::"AccessStepMode", s.allow_magic_link
FROM t, (VALUES
    (1, 'หัวหน้างาน', 'department_head', NULL, 'sign_only', true),
    (2, 'ฝ่ายบุคคลฯ', 'capability', 'access:approve:hr', 'sign_only', false),
    (3, 'แผนกเทคโนโลยีสารสนเทศ', 'capability', 'access:approve:it', 'sign_only', false)
) AS s(step_no, label, approver_kind, capability, mode, allow_magic_link)
WHERE t."id" IS NOT NULL
ON CONFLICT ("template_id", "step_no") DO NOTHING;

-- เช็คลิสต์งาน IT — ตอนเปิดสิทธิ์ (grant)
INSERT INTO "access_provision_task_templates" ("code", "label", "kind", "writes_back_to", "sort_order")
VALUES
    ('m365_mailbox', 'สร้างอีเมล Microsoft 365', 'grant', 'employee.email', 1),
    ('zkteco_enroll', 'ลงลายนิ้วมือเครื่องสแกน ZKTeco', 'grant', NULL, 2),
    ('nas_share', 'เปิดสิทธิ์ Synology NAS', 'grant', NULL, 3)
ON CONFLICT ("code") DO NOTHING;

-- เช็คลิสต์งาน IT — ตอนปิดสิทธิ์ (revoke)
INSERT INTO "access_provision_task_templates" ("code", "label", "kind", "writes_back_to", "sort_order")
VALUES
    ('m365_mailbox_close', 'ปิด/โอนอีเมล Microsoft 365', 'revoke', NULL, 1),
    ('zkteco_remove', 'ลบลายนิ้วมือเครื่องสแกน ZKTeco', 'revoke', NULL, 2),
    ('nas_share_close', 'ปิดสิทธิ์ Synology NAS', 'revoke', NULL, 3)
ON CONFLICT ("code") DO NOTHING;

-- head_employee_id ปล่อย NULL ทุกแผนก — ไม่เดา ให้ผู้ดูแลกรอกผ่านหน้าตั้งค่าแผนกเอง
