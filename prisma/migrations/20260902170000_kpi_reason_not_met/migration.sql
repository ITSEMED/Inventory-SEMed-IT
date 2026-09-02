-- "สาเหตุ KPI ไม่ถึงเป้าหมาย" บนกระดาษ — คนละช่องกับ root_cause ("สาเหตุราก" ในตารางวิเคราะห์)
ALTER TABLE "kpi_period_notes" ADD COLUMN "reason_not_met" TEXT;
