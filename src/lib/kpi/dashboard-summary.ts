import "server-only";
import { unstable_cache } from "next/cache";
import { loadKpiYear } from "./load";

/**
 * สรุป KPI รายเดือนของเดือนปัจจุบัน + รายชื่อตัวชี้วัดที่มีปัญหา — ใช้ทำการ์ด "KPI เดือนนี้"
 * บนหน้าแรก (`KpiMonthCard` component) เอาเฉพาะ KPI รอบเดือน (ไม่รวมรายไตรมาส/รายปี ที่ตัวเลข
 * "เดือนนี้" ไม่มีความหมายตรง ๆ) — รวมสองอย่างไว้ในฟังก์ชันเดียวเพื่อไม่ต้องเรียก `loadKpiYear()`
 * (คิวรีหนักที่สุดของโมดูลนี้) ซ้ำสองรอบ
 */
export type KpiMonthSummary = {
  year: number;
  month: number;
  pass: number;
  fail: number;
  noTarget: number;
  empty: number;
  unavailable: number;
  /** งวดของ KPI ที่ targetScope==="year" — มีข้อมูลแล้วแต่ไม่ตัดสินผ่าน/ไม่ผ่านรายเดือน (ดู
   *  compute.ts `computePeriod()`) แยกออกมาต่างหาก ไม่ปนกับ pass/fail/empty/noTarget */
  annualTarget: number;
  total: number;
};

export type KpiMonthProblem = {
  metricKey: string;
  metricName: string;
  status: "fail" | "empty";
};

export type KpiMonthCard = {
  summary: KpiMonthSummary;
  problems: KpiMonthProblem[];
};

const TH_OFFSET_MS = 7 * 60 * 60 * 1000;

async function computeKpiMonthCard(): Promise<KpiMonthCard> {
  const now = new Date(Date.now() + TH_OFFSET_MS);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const data = await loadKpiYear(year);

  let pass = 0;
  let fail = 0;
  let noTarget = 0;
  let empty = 0;
  let unavailable = 0;
  let annualTarget = 0;
  const problems: KpiMonthProblem[] = [];

  for (const m of data.metrics) {
    if (m.metric.cadence !== "monthly") continue;
    const p = m.periods.find((p) => p.period.month === month);
    if (!p || !p.effective) continue;
    switch (p.status) {
      case "pass":
        pass++;
        break;
      case "fail":
        fail++;
        problems.push({ metricKey: m.metric.key, metricName: m.metric.name, status: "fail" });
        break;
      case "no_target":
        noTarget++;
        break;
      case "empty":
        empty++;
        problems.push({ metricKey: m.metric.key, metricName: m.metric.name, status: "empty" });
        break;
      case "unavailable":
        unavailable++;
        break;
      case "annual_target":
        annualTarget++;
        break;
      default:
        break;
    }
  }
  const total = pass + fail + noTarget + empty + unavailable + annualTarget;
  return {
    summary: { year, month, pass, fail, noTarget, empty, unavailable, annualTarget, total },
    problems,
  };
}

// ไม่ผูก revalidateTag เพราะการ์ดนี้เป็นแค่ตัวเลขสรุปเสริม ไม่ต้องอัปเดตทันทีที่มีคนกรอก
// 10 นาที (เดิม 120 วิ): loadKpiYear() ดึงข้อมูลต้นทางทั้งปี (คำร้อง/เหตุขัดข้อง/งานกราฟิกทั้งปี) ทั้งที่การ์ดใช้แค่เดือนนี้
// — ทำ loader แบบรายเดือนต้องแยกเส้นทางคำนวณงวดออกจาก loadKpiYear ซึ่งเสี่ยงให้ตัวเลขการ์ดกับหน้า /kpi ไม่ตรงกัน จึงยืด TTL แทน
export const getCachedKpiMonthCard = unstable_cache(computeKpiMonthCard, ["kpi-month-card"], {
  revalidate: 600,
});
