-- RCA + CAPA — ตารางใหม่ล้วน ไม่แตะข้อมูลเดิม
CREATE TYPE "RcaStatus" AS ENUM ('analyzing', 'actioning', 'closed', 'cancelled');
CREATE TYPE "CapaKind" AS ENUM ('corrective', 'preventive');
CREATE TYPE "CapaStatus" AS ENUM ('pending', 'in_progress', 'done_pending_verify', 'verified', 'cancelled');

CREATE TABLE "rca_cases" (
    "id" SERIAL NOT NULL,
    "case_no" VARCHAR(20) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "problem" TEXT NOT NULL,
    "status" "RcaStatus" NOT NULL DEFAULT 'analyzing',
    "whys" JSONB NOT NULL DEFAULT '[]',
    "fishbone" JSONB NOT NULL DEFAULT '{}',
    "root_cause" TEXT,
    "owner_email" VARCHAR(120) NOT NULL,
    "asset_id" INTEGER,
    "asset_label" VARCHAR(200),
    "repair_ticket_id" INTEGER,
    "repair_request_id" INTEGER,
    "incident_id" INTEGER,
    "problem_note_id" INTEGER,
    "parent_case_id" INTEGER,
    "close_summary" TEXT,
    "cancel_reason" TEXT,
    "created_by_email" VARCHAR(120),
    "closed_at" TIMESTAMP(3),
    "closed_by_email" VARCHAR(120),
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rca_cases_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "capa_actions" (
    "id" SERIAL NOT NULL,
    "rca_case_id" INTEGER NOT NULL,
    "kind" "CapaKind" NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "detail" TEXT,
    "addresses_cause" VARCHAR(300),
    "owner_email" VARCHAR(120) NOT NULL,
    "due_date" DATE NOT NULL,
    "due_date_history" JSONB NOT NULL DEFAULT '[]',
    "status" "CapaStatus" NOT NULL DEFAULT 'pending',
    "done_at" TIMESTAMP(3),
    "evidence_note" TEXT,
    "success_criteria" TEXT,
    "verify_after_date" DATE,
    "verified_at" TIMESTAMP(3),
    "verified_by_email" VARCHAR(120),
    "verify_note" TEXT,
    "cancel_reason" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "capa_actions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "capa_attachments" (
    "id" SERIAL NOT NULL,
    "capa_action_id" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_name" VARCHAR(200),
    "content_type" VARCHAR(100),
    "uploaded_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "capa_attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rca_cases_case_no_key" ON "rca_cases"("case_no");
CREATE INDEX "rca_cases_status_idx" ON "rca_cases"("status");
CREATE INDEX "rca_cases_owner_email_idx" ON "rca_cases"("owner_email");
CREATE INDEX "rca_cases_asset_id_idx" ON "rca_cases"("asset_id");
CREATE INDEX "rca_cases_deleted_at_idx" ON "rca_cases"("deleted_at");
CREATE INDEX "capa_actions_rca_case_id_idx" ON "capa_actions"("rca_case_id");
CREATE INDEX "capa_actions_owner_email_status_idx" ON "capa_actions"("owner_email", "status");
CREATE INDEX "capa_actions_due_date_idx" ON "capa_actions"("due_date");
CREATE INDEX "capa_attachments_capa_action_id_idx" ON "capa_attachments"("capa_action_id");

ALTER TABLE "rca_cases" ADD CONSTRAINT "rca_cases_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rca_cases" ADD CONSTRAINT "rca_cases_repair_ticket_id_fkey" FOREIGN KEY ("repair_ticket_id") REFERENCES "repair_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rca_cases" ADD CONSTRAINT "rca_cases_repair_request_id_fkey" FOREIGN KEY ("repair_request_id") REFERENCES "repair_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rca_cases" ADD CONSTRAINT "rca_cases_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "system_incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rca_cases" ADD CONSTRAINT "rca_cases_problem_note_id_fkey" FOREIGN KEY ("problem_note_id") REFERENCES "asset_problem_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "rca_cases" ADD CONSTRAINT "rca_cases_parent_case_id_fkey" FOREIGN KEY ("parent_case_id") REFERENCES "rca_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "capa_actions" ADD CONSTRAINT "capa_actions_rca_case_id_fkey" FOREIGN KEY ("rca_case_id") REFERENCES "rca_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "capa_attachments" ADD CONSTRAINT "capa_attachments_capa_action_id_fkey" FOREIGN KEY ("capa_action_id") REFERENCES "capa_actions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
