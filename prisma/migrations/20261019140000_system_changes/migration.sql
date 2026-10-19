-- การเปลี่ยนแปลงระบบ (change management) แบบมีสายอนุมัติ — แบบที่ผู้ใช้เลือก: docs/mockups/changes-nx-a.html
-- ระบบในขอบเขต · ใบขอเปลี่ยนแปลง (CHG-ปี-ลำดับ) · ขั้นอนุมัติ (หัวหน้า IT → เจ้าของระบบ → ผู้อำนวยการ ตามความเสี่ยง)
-- CreateTable
CREATE TABLE "change_systems" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(150),
    "owner_employee_id" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "change_systems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_changes" (
    "id" SERIAL NOT NULL,
    "change_no" VARCHAR(30) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "system_id" INTEGER NOT NULL,
    "change_type" VARCHAR(10) NOT NULL,
    "impact" INTEGER NOT NULL,
    "likelihood" INTEGER NOT NULL,
    "risk_level" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "test_plan" TEXT NOT NULL,
    "rollback_plan" TEXT NOT NULL,
    "rollback_minutes" INTEGER NOT NULL,
    "planned_start" TIMESTAMP(3) NOT NULL,
    "planned_minutes" INTEGER NOT NULL,
    "downtime_minutes" INTEGER NOT NULL DEFAULT 0,
    "user_notice" TEXT,
    "implementer_email" VARCHAR(120) NOT NULL,
    "implementer_name" VARCHAR(120) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
    "result" VARCHAR(12),
    "started_at" TIMESTAMP(3),
    "ended_at" TIMESTAMP(3),
    "actual_downtime_minutes" INTEGER,
    "result_note" TEXT,
    "cancel_reason" TEXT,
    "source_request_id" INTEGER,
    "incident_id" INTEGER,
    "rca_case_id" INTEGER,
    "submitted_at" TIMESTAMP(3),
    "created_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_change_approvals" (
    "id" SERIAL NOT NULL,
    "change_id" INTEGER NOT NULL,
    "step_no" INTEGER NOT NULL,
    "role" VARCHAR(20) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "approver_employee_id" INTEGER,
    "retroactive" BOOLEAN NOT NULL DEFAULT false,
    "decision" VARCHAR(10) NOT NULL DEFAULT 'pending',
    "decided_at" TIMESTAMP(3),
    "decided_by_name" VARCHAR(120),
    "decided_by_email" VARCHAR(120),
    "decided_via" VARCHAR(10),
    "note" TEXT,
    "token_hash" VARCHAR(64),
    "token_expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_change_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "change_systems_code_key" ON "change_systems"("code");

-- CreateIndex
CREATE UNIQUE INDEX "system_changes_change_no_key" ON "system_changes"("change_no");

-- CreateIndex
CREATE INDEX "system_changes_status_planned_start_idx" ON "system_changes"("status", "planned_start");

-- CreateIndex
CREATE INDEX "system_changes_system_id_planned_start_idx" ON "system_changes"("system_id", "planned_start");

-- CreateIndex
CREATE UNIQUE INDEX "system_change_approvals_token_hash_key" ON "system_change_approvals"("token_hash");

-- CreateIndex
CREATE INDEX "system_change_approvals_approver_employee_id_decision_idx" ON "system_change_approvals"("approver_employee_id", "decision");

-- CreateIndex
CREATE UNIQUE INDEX "system_change_approvals_change_id_step_no_key" ON "system_change_approvals"("change_id", "step_no");

-- AddForeignKey
ALTER TABLE "change_systems" ADD CONSTRAINT "change_systems_owner_employee_id_fkey" FOREIGN KEY ("owner_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_changes" ADD CONSTRAINT "system_changes_system_id_fkey" FOREIGN KEY ("system_id") REFERENCES "change_systems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_changes" ADD CONSTRAINT "system_changes_source_request_id_fkey" FOREIGN KEY ("source_request_id") REFERENCES "repair_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_changes" ADD CONSTRAINT "system_changes_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "system_incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_changes" ADD CONSTRAINT "system_changes_rca_case_id_fkey" FOREIGN KEY ("rca_case_id") REFERENCES "rca_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_change_approvals" ADD CONSTRAINT "system_change_approvals_change_id_fkey" FOREIGN KEY ("change_id") REFERENCES "system_changes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_change_approvals" ADD CONSTRAINT "system_change_approvals_approver_employee_id_fkey" FOREIGN KEY ("approver_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ระบบตั้งต้น (ระบบทั้งหมดอยู่บนคลาวด์ โปรแกรมเมอร์ในบ้านแก้เอง) — ผู้ดูแลแก้ชื่อ/เจ้าของระบบ/เพิ่มระบบได้ที่หน้า /changes
INSERT INTO "change_systems" ("code", "name", "description", "sort_order", "updated_at") VALUES
    ('HIS', 'HIS', 'ระบบโรงพยาบาล', 10, CURRENT_TIMESTAMP),
    ('CRM', 'CRM', 'ระบบลูกค้าสัมพันธ์', 20, CURRENT_TIMESTAMP),
    ('INVENTORY', 'Inventory', 'ระบบนี้ (ทรัพย์สินและงาน IT)', 30, CURRENT_TIMESTAMP),
    ('CHECKPOINT', 'Checkpoint', 'ตรวจระบบ IT ประจำวัน', 40, CURRENT_TIMESTAMP),
    ('OTHER', 'อื่น ๆ', 'เครือข่าย Microsoft 365 และระบบอื่น', 90, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- สิทธิ์โมดูลใหม่ change (ADR 0021): staff (โปรแกรมเมอร์) ขอ/ลงมือ/บันทึกผลได้ · การอนุมัติไม่ใช่สิทธิ์ของบทบาท
-- แต่ผูกกับตัวผู้อนุมัติตามสาย (SystemChangeApproval.approverEmployeeId) · ลบได้เฉพาะใบร่าง
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, c.cap FROM "roles" r, (VALUES
    ('change:view'),('change:create'),('change:update'),('change:delete')
) AS c(cap)
WHERE r.key = 'staff'
ON CONFLICT DO NOTHING;

-- viewer เห็นทะเบียนการเปลี่ยนแปลงได้ (อ่านอย่างเดียว) เหมือนโมดูลทั่วไป
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, 'change:view' FROM "roles" r
WHERE r.key = 'viewer'
ON CONFLICT DO NOTHING;

