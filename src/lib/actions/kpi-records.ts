"use server";

import { requireAuth, hasCap } from "./_session";
import { loadKpiYear } from "@/lib/kpi/load";
import { findAutoSource } from "@/lib/kpi/definitions";
import type { KpiRecord } from "@/lib/kpi/compute";

/**
 * ดึงรายการที่ประกอบเป็นตัวเลข KPI ของงวดหนึ่ง (drill-down "ดูรายการ")
 *
 * แยกไฟล์จาก kpi.ts โดยตั้งใจ — ไฟล์นั้นเป็น mutation ล้วนที่ทุก export ใช้ requireCap("kpi:update")
 * วางของที่ requireAuth ปนไว้จะชวนให้คนแก้ต่อก๊อป guard ผิด
 *
 * requireAuth() ไม่ใช่ requireCap เพราะเป็นการ "อ่าน" ข้อมูลที่ผู้ใช้เห็นอยู่แล้วบนตาราง KPI
 * (แพทเทิร์นเดียวกับ getKpiExportData ใน kpi-export.ts) — guard บังคับโดย ui-conventions.test.ts
 *
 * เรียก loadKpiYear ด้วย withRecords:true ทุกครั้ง — คนละ code path จาก loadKpiYear ที่หน้าอื่น
 * (ภาพรวม/dashboard/portfolio/overlay PDF/export Excel) เรียกโดยไม่เปิด flag นี้เลย จึงไม่กระทบ
 * ความเร็วของหน้าเหล่านั้น
 */
export async function getKpiPeriodRecords(input: {
  metricKey: string;
  year: number;
  month: number;
}): Promise<{
  success: boolean;
  error?: string;
  data?: {
    columns: string[];
    records: KpiRecord[];
    locked: boolean;
    lockedValue: number | null;
    liveValue: number | null;
    inputs: Record<string, number | null>;
    canOpenDesign: boolean;
  };
}> {
  await requireAuth();
  try {
    const [data, canOpenDesign] = await Promise.all([
      loadKpiYear(input.year, { metricKey: input.metricKey, withRecords: true }),
      hasCap("design:update"),
    ]);
    const metricYear = data.metrics.find((m) => m.metric.key === input.metricKey);
    if (!metricYear) return { success: false, error: "ไม่พบ KPI นี้" };

    const source = findAutoSource(metricYear.metric.autoSourceKey);
    if (!source || !source.recordColumns) return { success: false, error: "ตัวชี้วัดนี้ไม่มีรายการอ้างอิงให้ดู" };

    const period = metricYear.periods.find((p) => p.period.month === input.month);
    if (!period) return { success: false, error: "ไม่พบงวดนี้" };

    let records = period.records ?? [];
    // ซ่อน href ของงานกราฟิก (G1/G3) สำหรับผู้ใช้ที่ไม่มีสิทธิ์เปิดหน้า /design/[id] — /design ใช้
    // requireCap("design:update") แต่หน้า KPI ใช้แค่ requireAuth() ปุ่มโผล่ทุกงวดทุกแถวแล้ว (ไม่ใช่แค่
    // แถวที่ตกเหมือนของเดิม) จึงจะไปชนสิทธิ์บ่อยกว่าเดิมมาก ถ้าไม่กรองตรงนี้
    if (!canOpenDesign && (source.key === "design_ontime" || source.key === "design_delivered_count")) {
      records = records.map((r) => ({ ...r, href: undefined }));
    }

    return {
      success: true,
      data: {
        columns: [...source.recordColumns],
        records,
        locked: period.locked,
        lockedValue: period.locked ? period.value : null,
        liveValue: period.liveValue ?? null,
        inputs: period.inputs,
        canOpenDesign,
      },
    };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ดึงรายการไม่สำเร็จ" };
  }
}
