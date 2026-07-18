"use server";

import { getAlerts } from "@/lib/alerts";
import { requireAuth } from "./_session";

/** จำนวนแจ้งเตือนเร่งด่วน (สำหรับกระดิ่ง topbar) */
export async function getAlertCount(): Promise<number> {
  try {
    await requireAuth();
    const a = await getAlerts();
    return a.urgentCount;
  } catch {
    return 0;
  }
}
