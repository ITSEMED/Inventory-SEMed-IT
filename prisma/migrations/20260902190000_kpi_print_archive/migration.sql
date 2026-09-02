-- สำเนา PDF ทุกครั้งที่กดพิมพ์ใบ KPI — เก็บทุกครั้งไม่ทับของเดิม
CREATE TABLE "kpi_print_archives" (
    "id" SERIAL NOT NULL,
    "metric_id" INTEGER NOT NULL,
    "period_year" INTEGER NOT NULL,
    "file_path" TEXT NOT NULL,
    "printed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "printed_by_email" VARCHAR(120),

    CONSTRAINT "kpi_print_archives_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "kpi_print_archives_metric_id_period_year_idx" ON "kpi_print_archives"("metric_id", "period_year");

ALTER TABLE "kpi_print_archives" ADD CONSTRAINT "kpi_print_archives_metric_id_fkey" FOREIGN KEY ("metric_id") REFERENCES "kpi_metrics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
