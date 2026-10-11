import { getTicketConfig } from "@/lib/ticket-config";

/** วงเงินอนุมัติใบซ่อม (บาท) — เกินวงเงินนี้ต้องมีคนกด "อนุมัติ" ก่อนถึงจะปิดงานได้ (ทำงานต่อได้ปกติระหว่างนั้น)
 *  ตั้งค่าได้ที่ /settings/repair-approval (key เดียวกับ getTicketConfig().repairApprovalThreshold — แหล่งเดียว ไม่ให้ค่าเพี้ยนกัน) */
export async function getRepairApprovalThreshold(): Promise<number> {
  const cfg = await getTicketConfig();
  return cfg.repairApprovalThreshold;
}

/** true = ค่าใช้จ่ายเกินวงเงิน ต้องมีคนอนุมัติก่อนปิดงาน (ยังทำงานต่อได้ปกติ) */
export function needsRepairApproval(cost: number | null | undefined, threshold: number): boolean {
  return cost != null && cost > threshold;
}
