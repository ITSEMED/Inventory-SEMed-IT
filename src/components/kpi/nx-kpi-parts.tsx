import { KPI_STATUS_META } from "@/components/kpi/kpi-status";
import type { KpiStatus } from "@/lib/kpi/compute";

/**
 * ป้ายสถานะของหมวด KPI ในธีม nx: จุดสี + ข้อความเสมอ — สีมาจาก data-s ใน nx-kpi.css ข้อความมาจาก KPI_STATUS_META (แหล่งเดียว)
 * status รับได้ทั้ง KpiStatus และผลของรายการ (counted / missed / excluded) ซึ่งต้องส่ง label มาเอง
 */
export function Status({ status, label }: { status: string; label?: string }) {
  return <span className="nxkpi-st" data-s={status}><i />{label ?? KPI_STATUS_META[status as KpiStatus]?.label ?? status}</span>;
}
