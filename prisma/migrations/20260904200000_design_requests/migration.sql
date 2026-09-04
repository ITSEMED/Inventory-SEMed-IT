-- โมดูลกราฟิก (DesignRequest + DesignRequestPause) — เฟส 3 ของแผน "งานสั่งทำ" HIS/CRM/กราฟิก
-- ออกแบบร่วมกับผู้ใช้ 2569-09-04 — ดูเหตุผลเต็มใน CLAUDE.md และแผนที่
-- C:\Users\IT\.claude\plans\kpi-it-peaceful-duckling.md (หัวข้อ "เฟส 3" / "กลไกหยุดนาฬิกา")
--
-- ตารางใหม่ล้วน ไม่แตะของเดิม — ไม่มีความเสี่ยงย้อนหลังกับข้อมูล/ตัวเลข KPI ที่มีอยู่แล้ว

-- ── 1) enum สถานะงานกราฟิก ────────────────────────────────────────────────
CREATE TYPE "DesignRequestStatus" AS ENUM ('new', 'accepted', 'in_progress', 'waiting_info', 'review', 'delivered', 'cancelled');

-- ── 2) ตารางคำของานกราฟิก ─────────────────────────────────────────────────
CREATE TABLE "design_requests" (
  "id" SERIAL NOT NULL,
  "request_no" VARCHAR(30) NOT NULL,
  "track_token" VARCHAR(8),
  "requester_name" VARCHAR(100) NOT NULL,
  "requester_phone" VARCHAR(30),
  "department_id" INTEGER,
  "work_type" VARCHAR(50) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT NOT NULL,
  "size_spec" VARCHAR(200),
  "quantity" INTEGER,
  "channel" VARCHAR(50),
  "requested_due_date" DATE NOT NULL,
  "committed_due_date" DATE,
  "status" "DesignRequestStatus" NOT NULL DEFAULT 'new',
  "assigned_to_email" VARCHAR(120),
  "accepted_at" TIMESTAMP(3),
  "delivered_at" TIMESTAMP(3),
  "closed_at" TIMESTAMP(3),
  "attachments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "deliverables" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "extra_data" JSONB,
  "rating" INTEGER,
  "rating_comment" TEXT,
  "rated_at" TIMESTAMP(3),
  "ip_address" VARCHAR(45),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "design_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "design_requests_request_no_key" ON "design_requests"("request_no");
CREATE UNIQUE INDEX "design_requests_track_token_key" ON "design_requests"("track_token");
CREATE INDEX "design_requests_status_idx" ON "design_requests"("status");
CREATE INDEX "design_requests_committed_due_date_idx" ON "design_requests"("committed_due_date");
CREATE INDEX "design_requests_delivered_at_idx" ON "design_requests"("delivered_at");
CREATE INDEX "design_requests_deleted_at_idx" ON "design_requests"("deleted_at");
CREATE INDEX "design_requests_assigned_to_email_idx" ON "design_requests"("assigned_to_email");
ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_department_id_fkey"
  FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── 3) ตารางช่วงเวลาหยุดนาฬิกา (interval ไม่ใช่ยอดสะสม — ดูเหตุผลใน CLAUDE.md) ──
CREATE TABLE "design_request_pauses" (
  "id" SERIAL NOT NULL,
  "request_id" INTEGER NOT NULL,
  "started_at" TIMESTAMP(3) NOT NULL,
  "ended_at" TIMESTAMP(3),
  "reason" VARCHAR(60) NOT NULL,
  "note" TEXT NOT NULL,
  "by_email" VARCHAR(120) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "design_request_pauses_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "design_request_pauses_request_id_started_at_idx" ON "design_request_pauses"("request_id", "started_at");
ALTER TABLE "design_request_pauses" ADD CONSTRAINT "design_request_pauses_request_id_fkey"
  FOREIGN KEY ("request_id") REFERENCES "design_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
