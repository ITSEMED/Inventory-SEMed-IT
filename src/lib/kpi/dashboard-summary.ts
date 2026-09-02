import "server-only";
import { unstable_cache } from "next/cache";
import { loadKpiYear } from "./load";

/**
 * สรุป KPI รายเดือนของเดือนปัจจุบัน — ใช้ทำการ์ด "KPI เดือนนี้" บนหน้าแรก/วันนี้
 * เอาเฉพาะ KPI รอบเดือน (ไม่รวมรายไตรมาส/รายปี ที่ตัวเลข "เดือนนี้" ไม่มีความหมายตรง ๆ)
 */
export type KpiMonthSummary = {
  year: number;
  month: number;
  pass: number;
  fail: number;
  noTarget: number;
  empty: number;
  unavailable: number;
  total: number;
};

const TH_OFFSET_MS = 7 * 60 * 60 * 1000;

async function computeCurrentMonthSummary(): Promise<KpiMonthSummary> {
  const now = new Date(Date.now() + TH_OFFSET_MS);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const data = await loadKpiYear(year);

  let pass = 0;
  let fail = 0;
  let noTarget = 0;
  let empty = 0;
  let unavailable = 0;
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
        break;
      case "no_target":
        noTarget++;
        break;
      case "empty":
        empty++;
        break;
      case "unavailable":
        unavailable++;
        break;
      default:
        break;
    }
  }
  const total = pass + fail + noTarget + empty + unavailable;
  return { year, month, pass, fail, noTarget, empty, unavailable, total };
}

// cache สั้น เหมือนการ์ดสถิติอื่นบนหน้าแรก (getDashboardCounts) — ไม่ผูก revalidateTag เพราะการ์ดนี้
// เป็นแค่ตัวเลขสรุปเสริม ไม่ต้องอัปเดตทันทีที่มีคนกรอก
export const getCachedKpiMonthSummary = unstable_cache(computeCurrentMonthSummary, ["kpi-month-summary"], {
  revalidate: 120,
});
