/**
 * สีของ % ทันกำหนด (SLA) บนจอและ PDF — แหล่งเดียว (เดิมเขียน `>= 90 ? … : >= 70 ? …` ซ้ำ 5 จุด)
 *
 * เขียว 90% = เป้า KPI M2/P1 ตั้งต้น (/kpi/settings) · ตั้งใจไม่ทำเป็นค่าตั้งแยกที่ /settings/policies
 * เพราะจะกลายเป็นเป้าสองที่ — ถ้าจะให้ตามเป้า KPI จริง ให้ส่งเป้าจาก KpiMetric เข้ามาที่ `good`
 */
export const SLA_GOOD_PCT = 90;
export const SLA_WATCH_PCT = 70;

export type SlaBand = "ok" | "warn" | "crit";

export function slaBand(pct: number | null | undefined, good: number = SLA_GOOD_PCT, watch: number = SLA_WATCH_PCT): SlaBand | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  return pct >= good ? "ok" : pct >= watch ? "warn" : "crit";
}

/** สี CSS ของธีม nx — ไม่มีค่า = สีจาง */
export const slaBandColor = (pct: number | null | undefined) => {
  const b = slaBand(pct);
  return b == null ? "var(--nx-muted)" : `var(--nx-${b})`;
};

/** โทนของรายงาน PDF/การ์ดรายงาน ("critical" แทน "crit") — ไม่มีค่า = undefined */
export const slaReportTone = (pct: number | null | undefined): "ok" | "warn" | "critical" | undefined => {
  const b = slaBand(pct);
  return b == null ? undefined : b === "crit" ? "critical" : b;
};
