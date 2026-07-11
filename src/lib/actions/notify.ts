"use server";

import { requireAdmin } from "./_session";
import { getAlerts } from "@/lib/alerts";
import { postDiscord, formatAlertsDigest } from "@/lib/notify";

/** ทดสอบส่งสรุป alert เข้า Discord ทันที (admin เท่านั้น) */
export async function sendTestDigest(): Promise<{ ok: boolean; error?: string; sent?: boolean }> {
  try {
    await requireAdmin();
    const alerts = await getAlerts();
    const payload =
      formatAlertsDigest(alerts) ?? {
        embeds: [{
          title: "🔔 ทดสอบ SEMed IT",
          description: "ทดสอบการเชื่อมต่อ Discord สำเร็จ — ตอนนี้ไม่มีรายการแจ้งเตือนค้าง",
          color: 0x22c55e,
        }],
      };
    const r = await postDiscord(payload);
    return r.ok ? { ok: true, sent: true } : { ok: false, error: r.error };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
