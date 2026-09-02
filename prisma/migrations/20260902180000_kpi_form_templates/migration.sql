-- แม่แบบ PDF ว่างของฟอร์ม FM-MR-16-1 (ใบเดียวใช้ได้ทุก KPI) + ตำแหน่งช่องที่วางทับตอนพิมพ์
CREATE TABLE "kpi_form_templates" (
    "id" SERIAL NOT NULL,
    "pdf_path" TEXT NOT NULL,
    "page_width" DOUBLE PRECISION NOT NULL,
    "page_height" DOUBLE PRECISION NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_email" VARCHAR(120),

    CONSTRAINT "kpi_form_templates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "kpi_form_field_placements" (
    "id" SERIAL NOT NULL,
    "template_id" INTEGER NOT NULL,
    "field_key" VARCHAR(60) NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "font_size" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "align" VARCHAR(10) NOT NULL DEFAULT 'left',
    "row_count" INTEGER NOT NULL DEFAULT 1,
    "row_height" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "kpi_form_field_placements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "kpi_form_field_placements_template_id_field_key_key" ON "kpi_form_field_placements"("template_id", "field_key");

ALTER TABLE "kpi_form_field_placements" ADD CONSTRAINT "kpi_form_field_placements_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "kpi_form_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
