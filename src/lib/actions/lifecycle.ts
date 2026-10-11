"use server";

import { requireAdmin } from "@/lib/actions/_session";
import { setAppSettings } from "@/lib/actions/app-settings";
import { logAudit } from "@/lib/actions/audit";
import { USEFUL_LIFE_KEY } from "@/lib/lifecycle/report";

/** บันทึกอายุใช้งานต่อหมวด (map: categoryCode → ปี as string). ค่าว่าง/≤0 = ตัดออก (ใช้ default) */
export async function saveLifecycleConfig(map: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireAdmin();
    const clean: Record<string, number> = {};
    for (const [code, raw] of Object.entries(map)) {
      const n = Math.floor(Number(raw));
      if (Number.isFinite(n) && n > 0 && n <= 20) clean[code] = n;
    }
    const res = await setAppSettings({ [USEFUL_LIFE_KEY]: JSON.stringify(clean) });
    if (res.ok) {
      const list = Object.entries(clean).map(([code, y]) => `${code}=${y} ปี`).join(", ");
      await logAudit({ entity: "app_setting", entityRef: USEFUL_LIFE_KEY, action: "update", byEmail: op.email, summary: list ? `ตั้งอายุใช้งานอุปกรณ์: ${list}` : "ล้างค่าตั้งอายุใช้งานอุปกรณ์ทั้งหมด (กลับไปใช้ค่าเริ่มต้น)" });
    }
    return res;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
