import "server-only";
import type { Rule } from "../types";
import { listPendingKpiPeriods } from "@/lib/kpi/pending";

/** งวด KPI ที่ถึงกำหนดกรอกแล้วแต่ยังไม่มีใครกรอก — ใช้ query เดียวกับหมวดแจ้งเตือน kpiPending */
const rule: Rule = {
  id: "kpi-unfilled",
  title: "งวด KPI ที่ยังไม่ได้กรอก",
  description: "งวด KPI (รายเดือน/ไตรมาส/ปี) ที่ถึงกำหนดแล้วแต่ยังไม่มีใครบันทึกค่าดิบ",
  severity: "info",
  scope: "kpi",
  async run() {
    const rows = await listPendingKpiPeriods();
    return rows.map((r) => ({
      label: `${r.metricName} · ${r.periodLabel}`,
      detail: "ยังไม่กรอกค่าดิบสำหรับงวดนี้",
      href: `/kpi/${r.metricKey}`,
    }));
  },
};
export default rule;
