-- Seed สายอนุมัติของใบแก้ไขสิทธิ์ (FM-IT-09) — ต้องแยกไฟล์จาก ADD VALUE 'modify' (ดูคอมเมนต์ในไฟล์ก่อนหน้า)
-- สายอนุมัติเดียวกับ grant เป๊ะ: IT → หัวหน้า → HR → กรรมการผู้จัดการ (ตกลงกับผู้ใช้แล้ว)
WITH t AS (
    INSERT INTO "access_approval_templates" ("kind", "version", "updated_at")
    VALUES ('modify', 1, CURRENT_TIMESTAMP)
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
