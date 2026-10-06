/**
 * ค่า KPI M3 (เวลาเริ่มดำเนินการเมื่อเกิดเหตุขัดข้อง) ของเดือนปัจจุบัน สำหรับหน้า /incidents
 *
 * เรียกตัวคำนวณของ KPI ตรง ๆ (AUTO_CALCULATORS ใน lib/kpi/compute.ts) และอ่านเป้าจากตาราง KpiMetric —
 * ห้ามคิดค่าเฉลี่ยเองในหน้าจอ ตัวเลขที่เห็นที่นี่ต้องตรงกับหน้า /kpi ของงวดเดียวกันเสมอ
 * (งวดที่ล็อกแล้วหน้า /kpi ใช้ snapshot — เดือนปัจจุบันยังไม่ถูกล็อก จึงคำนวณสดเหมือนกัน)
 */
import { prisma } from "@/lib/prisma";
import { DEFAULT_BUSINESS_HOURS } from "@/lib/business-hours";
import { AUTO_CALCULATORS } from "@/lib/kpi/compute";
import { resolveRange } from "@/lib/report-range";

const M3_SOURCE = "incident_response_time";

/** เป้าของ M3 เป็นนาที — null = ยังไม่ได้ตั้งเป้า (ไม่เดาค่า 30 เอง เป้าแก้ได้จากหน้าเว็บ) */
export async function loadIncidentM3Target(): Promise<number | null> {
  const metric = await prisma.kpiMetric.findFirst({
    where: { autoSourceKey: M3_SOURCE, effectiveToYear: null },
    select: { targetValue: true },
    orderBy: { id: "desc" },
  });
  return metric?.targetValue != null ? Number(metric.targetValue) : null;
}

export async function loadIncidentM3(now: Date): Promise<{ avg: number | null; target: number | null; monthLabel: string; count: number }> {
  const range = resolveRange({ period: "month" }, now);
  const [incidents, target] = await Promise.all([
    prisma.systemIncident.findMany({
      where: { deletedAt: null, detectedAt: { gte: range.from, lte: range.to } },
      select: { id: true, category: true, detectedAt: true, actionStartedAt: true, mitigatedAt: true, title: true },
    }),
    loadIncidentM3Target(),
  ]);
  // สูตรนี้ไม่ใช้เวลาทำการ (นับนาทีตามนาฬิกา) — ส่งค่าเริ่มต้นให้ครบตามชนิดของ AutoInput
  const result = AUTO_CALCULATORS[M3_SOURCE]({ range, businessHours: DEFAULT_BUSINESS_HOURS, incidents, now });
  return { avg: result.value ?? null, target, monthLabel: "เดือนนี้", count: incidents.length };
}
