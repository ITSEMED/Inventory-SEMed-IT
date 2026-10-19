-- ทะเบียน PDPA กลางทั้งองค์กร (แทน DPO) — แบบที่ผู้ใช้เลือก: docs/mockups/pdpa-register.html
-- กิจกรรมการประมวลผล (RoPA ม.39) · คำขอเจ้าของข้อมูล (ม.30-36, ตอบภายใน 30 วัน) · เหตุละเมิด (ม.37, แจ้ง สคส. ภายใน 72 ชม.)
CREATE TABLE "pdpa_activities" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "department_id" INTEGER,
    "data_subjects" VARCHAR(300) NOT NULL,
    "purpose" TEXT NOT NULL,
    "data_categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "legal_basis" VARCHAR(30) NOT NULL,
    "sensitive_basis" VARCHAR(40),
    "recipients" TEXT,
    "cross_border" TEXT,
    "retention" VARCHAR(300) NOT NULL,
    "security_measures" TEXT,
    "reviewed_at" DATE,
    "reviewed_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pdpa_activities_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pdpa_activities_department_id_idx" ON "pdpa_activities"("department_id");
ALTER TABLE "pdpa_activities" ADD CONSTRAINT "pdpa_activities_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "pdpa_requests" (
    "id" SERIAL NOT NULL,
    "request_no" VARCHAR(30) NOT NULL,
    "request_type" VARCHAR(20) NOT NULL,
    "subject_name" VARCHAR(200) NOT NULL,
    "subject_type" VARCHAR(60) NOT NULL,
    "contact" VARCHAR(200),
    "department_id" INTEGER,
    "detail" TEXT NOT NULL,
    "received_at" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'open',
    "response" TEXT,
    "closed_at" TIMESTAMP(3),
    "handled_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pdpa_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pdpa_requests_request_no_key" ON "pdpa_requests"("request_no");
CREATE INDEX "pdpa_requests_status_due_date_idx" ON "pdpa_requests"("status", "due_date");
ALTER TABLE "pdpa_requests" ADD CONSTRAINT "pdpa_requests_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "pdpa_breaches" (
    "id" SERIAL NOT NULL,
    "breach_no" VARCHAR(30) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "department_id" INTEGER,
    "discovered_at" TIMESTAMP(3) NOT NULL,
    "affected_count" INTEGER,
    "data_categories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "risk_level" VARCHAR(10),
    "contained_at" TIMESTAMP(3),
    "containment" TEXT,
    "office_notified_at" TIMESTAMP(3),
    "office_not_required_reason" TEXT,
    "subjects_notified_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "reported_by_email" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "pdpa_breaches_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pdpa_breaches_breach_no_key" ON "pdpa_breaches"("breach_no");
ALTER TABLE "pdpa_breaches" ADD CONSTRAINT "pdpa_breaches_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- สิทธิ์โมดูลใหม่ pdpa (ADR 0021): บทบาท staff ได้ "ดู" อย่างเดียว · เพิ่ม/แก้/ลบ เป็นของผู้ดูแล (ข้อมูลอ่อนไหว)
-- viewer ไม่ได้ · ผู้ดูแลระบบได้ทุกสิทธิ์อยู่แล้ว
INSERT INTO "role_capabilities" ("role_id","capability")
SELECT r.id, c.cap FROM "roles" r, (VALUES
    ('pdpa:view')
) AS c(cap)
WHERE r.key = 'staff'
ON CONFLICT DO NOTHING;
