"use server";

import { getAlerts } from "@/lib/alerts";

/** จำนวนแจ้งเตือนเร่งด่วน (สำหรับกระดิ่ง topbar) */
export async function getAlertCount(): Promise<number> {
  try {
    const a = await getAlerts();
    return a.urgentCount;
  } catch {
    return 0;
  }
}
