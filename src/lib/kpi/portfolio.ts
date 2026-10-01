import type { KpiYearData } from "./load";
import { periodLabel } from "./definitions";

/**
 * การคำนวณระดับ "ภาพรวมทั้งพอร์ต" สำหรับหน้า /kpi (ต่างจาก compute.ts ที่คำนวณทีละ KPI) —
 * กติกาที่ตกลงกับผู้ใช้ผ่าน /grilling 2569-09-03:
 *  1. นับเฉพาะ KPI รายเดือนเท่านั้น (รายไตรมาส/รายปีไม่มีแนวคิด "ทุกเดือน"/"เดือนติดกัน")
 *  2. ตัวหารของ % ผ่านเกณฑ์รวม = ทุกงวดที่ถึงกำหนดแล้ว (ผ่าน+ไม่ผ่าน+ยังไม่กรอก) — ตั้งใจนับ
 *     "ยังไม่กรอก" เป็นความเสี่ยงด้วย ไม่ตัดออกจากภาพรวม
 *  3. "จุดที่น่าเป็นห่วง" = สถานะ "ไม่ผ่าน" ติดกันจริง ≥2 เดือน — เดือนไหน "ยังไม่กรอก" คั่นกลาง
 *     ให้ตัดสาย (ไม่รู้ผลจริงของเดือนนั้น ไม่ควรฟันธงว่าแย่ต่อเนื่อง)
 */

export type PortfolioTrendPoint = {
  month: number;
  label: string;
  /** % ผ่านเกณฑ์ (0-100) — null ถ้าเดือนนั้นไม่มีงวดที่ถึงกำหนดเลย (เช่น ก่อนเริ่มใช้ชุด KPI ใหม่) */
  passRate: number | null;
  pass: number;
  fail: number;
  empty: number;
  /**
   * เดือนปัจจุบันที่ยังไม่จบ — ใช้ "แสดงผล" อย่างเดียว (เส้นประ/จุดกลวง) ไม่เปลี่ยนสูตร: ช่วงต้นเดือนยังกรอกไม่ครบ
   * "ยังไม่กรอก" ถูกนับเป็นความเสี่ยงตามกติกาข้อ 2 เส้นจึงดิ่งลงทุกต้นเดือน ซึ่งไม่ใช่แนวโน้มจริง
   */
  inProgress: boolean;
};

/** nowTh = ปี/เดือน (1-12) ตามปฏิทินไทย ณ ตอนนี้ — ไม่ส่งมา = ไม่มีเดือนไหนถือเป็น "ยังไม่จบ" */
export function getPortfolioPassRateTrend(data: KpiYearData, nowTh?: { year: number; month: number }): PortfolioTrendPoint[] {
  const monthly = data.metrics.filter((m) => m.metric.cadence === "monthly");
  const points: PortfolioTrendPoint[] = [];
  for (let month = 1; month <= 12; month++) {
    let pass = 0;
    let fail = 0;
    let empty = 0;
    for (const m of monthly) {
      const p = m.periods.find((p) => p.period.month === month);
      if (!p || !p.effective) continue;
      if (p.status === "pass") pass++;
      else if (p.status === "fail") fail++;
      else if (p.status === "empty") empty++;
      // สถานะอื่น (unavailable/no_target) ไม่นับทั้งตัวเศษ/ตัวหาร — เคสหายาก ยังไม่มีมติชัดว่าจัดยังไง
    }
    const due = pass + fail + empty;
    points.push({
      month,
      label: periodLabel({ year: data.year, month }, "monthly", { short: true }),
      passRate: due > 0 ? Math.round((pass / due) * 100) : null,
      pass,
      fail,
      empty,
      inProgress: nowTh != null && nowTh.year === data.year && nowTh.month === month,
    });
  }
  return points;
}

export type ConcerningMetric = {
  metricId: number;
  metricKey: string;
  metricName: string;
  /** ช่วงเดือนที่ไม่ผ่านติดกันยาวที่สุดที่พบในปีนี้ */
  months: { month: number; label: string }[];
};

export function getConcerningMetrics(data: KpiYearData): ConcerningMetric[] {
  const monthly = data.metrics.filter((m) => m.metric.cadence === "monthly");
  const out: ConcerningMetric[] = [];
  for (const m of monthly) {
    const effectivePeriods = [...m.periods].filter((p) => p.effective).sort((a, b) => a.period.month - b.period.month);
    let streak: typeof effectivePeriods = [];
    let bestStreak: typeof effectivePeriods = [];
    for (const p of effectivePeriods) {
      if (p.status === "fail") {
        streak = [...streak, p];
        if (streak.length > bestStreak.length) bestStreak = streak;
      } else {
        streak = []; // อะไรก็ตามที่ไม่ใช่ "ไม่ผ่าน" (รวม "ยังไม่กรอก") ตัดสายทันที
      }
    }
    if (bestStreak.length >= 2) {
      out.push({
        metricId: m.metric.id,
        metricKey: m.metric.key,
        metricName: m.metric.name,
        months: bestStreak.map((p) => ({ month: p.period.month, label: periodLabel(p.period, "monthly", { short: true }) })),
      });
    }
  }
  return out;
}
