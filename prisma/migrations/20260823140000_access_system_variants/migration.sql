-- ตัวเลือกย่อยของระบบที่ขอสิทธิ์ได้ (เช่น M365 → Basic/Standard) — แอดมินเพิ่ม/ลบ/แก้เองได้ทุกระบบ
-- (ตกลงกับผู้ใช้ 2569-08-23 ให้ทำเป็นระบบทั่วไป ไม่ผูกเฉพาะ M365)
CREATE TABLE "access_system_option_variants" (
    "id" SERIAL NOT NULL,
    "system_option_id" INTEGER NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "access_system_option_variants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "access_system_option_variants_system_option_id_code_key" ON "access_system_option_variants"("system_option_id", "code");

ALTER TABLE "access_system_option_variants" ADD CONSTRAINT "access_system_option_variants_system_option_id_fkey" FOREIGN KEY ("system_option_id") REFERENCES "access_system_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "access_request_systems" ADD COLUMN "variant_label" VARCHAR(60);

-- seed ตัวเลือกย่อยของ M365 (ตัวอย่างแรกที่ทำให้ระบบนี้เกิดขึ้น)
INSERT INTO "access_system_option_variants" ("system_option_id", "code", "label", "sort_order")
SELECT id, 'basic', 'Basic', 1 FROM "access_system_options" WHERE code = 'm365'
ON CONFLICT DO NOTHING;
INSERT INTO "access_system_option_variants" ("system_option_id", "code", "label", "sort_order")
SELECT id, 'standard', 'Standard', 2 FROM "access_system_options" WHERE code = 'm365'
ON CONFLICT DO NOTHING;

-- เช็คลิสต์งาน IT เพิ่มเติม: ยืนยันแพ็กเกจ M365 ที่ตั้งจริง แล้วเขียนกลับ Employee.m365Plan
-- (แบบเดียวกับ "สร้างอีเมล Microsoft 365" ที่เขียนกลับ employee.email อยู่แล้ว)
INSERT INTO "access_provision_task_templates" ("code", "label", "kind", "writes_back_to", "sort_order")
VALUES ('m365_plan', 'ตั้งค่าแพ็กเกจ Microsoft 365 (Basic/Standard)', 'grant', 'employee.m365Plan', 4)
ON CONFLICT DO NOTHING;
