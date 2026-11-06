"use server";

import { requireCap } from "./_session";
import { loadKpiYear } from "@/lib/kpi/load";
import type { ExportMetric, ExportPeriod } from "@/lib/kpi/export-sheet";

/**
 * ดึงข้อมูลใบ KPI สำหรับส่งออกไฟล์ (Excel/CSV)
 *
 * แยกเป็น action ต่างหากแทนการฝังข้อมูลมากับหน้าตั้งแต่แรก — "ส่งออกทั้งเล่ม" คือ 15 ใบ × 12 งวด
 * ถ้าฝังมากับ HTML ทุกครั้งที่เปิดหน้า จะหนักโดยที่คนส่วนใหญ่ไม่ได้กดส่งออก
 *
 * guard เป็น kpi:view เท่ากับหน้า /kpi (nav-view-caps) — เดิมเป็น requireAuth ทำให้บัญชีที่เปิดหน้า KPI ไม่ได้
 * ก็ยังดึงข้อมูลทั้งเล่มผ่าน action นี้ได้ (การแก้ไขทั้งหมดอยู่ใน kpi.ts ซึ่ง gate ด้วย kpi:update / kpi:admin)
 */
export async function getKpiExportData(input: { year: number; metricKey?: string }): Promise<{
  success: boolean;
  error?: string;
  data?: {
    year: number;
    metrics: { metric: ExportMetric; periods: ExportPeriod[]; summary: { inputs: Record<string, number | null>; value: number | null } }[];
  };
}> {
  await requireCap("kpi:view");
  try {
    const data = await loadKpiYear(input.year, input.metricKey ? { metricKey: input.metricKey } : undefined);
    return {
      success: true,
      data: {
        year: data.year,
        metrics: data.metrics.map((m) => ({
          metric: {
            name: m.metric.name,
            cadence: m.metric.cadence,
            unit: m.metric.unit,
            objective: m.metric.objective,
            indicator: m.metric.indicator,
            formula: m.metric.formula,
            targetText: m.metric.targetText,
            verifierName: m.metric.verifierName,
            approverName: m.metric.approverName,
            approverTitle: m.metric.approverTitle,
            inputs: m.metric.inputs,
          },
          periods: m.periods.map((p) => ({
            month: p.period.month,
            inputs: p.inputs,
            value: p.value,
            effective: p.effective,
            note: p.note,
          })),
          summary: m.summary,
        })),
      },
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ดึงข้อมูลไม่สำเร็จ" };
  }
}
