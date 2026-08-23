-- แม่แบบฟอร์ม PDF ต้นฉบับ (FM-IT-01/09/10) + ตำแหน่งช่องข้อมูลที่วางทับ — พิมพ์แบบวางค่าทับไฟล์เดิม
-- ตรง ๆ (แนว Crystal Reports) แทนวาดฟอร์มขึ้นใหม่ (ตกลงกับผู้ใช้ 2569-08-23)
CREATE TABLE "access_form_templates" (
    "id" SERIAL NOT NULL,
    "form_code" VARCHAR(20) NOT NULL,
    "pdf_path" TEXT NOT NULL,
    "page_width" DOUBLE PRECISION NOT NULL,
    "page_height" DOUBLE PRECISION NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_email" VARCHAR(120),

    CONSTRAINT "access_form_templates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "access_form_templates_form_code_key" ON "access_form_templates"("form_code");

CREATE TABLE "access_form_field_placements" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "field_key" VARCHAR(60) NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "font_size" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "align" VARCHAR(10) NOT NULL DEFAULT 'left',

    CONSTRAINT "access_form_field_placements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "access_form_field_placements_template_id_field_key_key" ON "access_form_field_placements"("template_id", "field_key");

ALTER TABLE "access_form_field_placements" ADD CONSTRAINT "access_form_field_placements_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "access_form_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
