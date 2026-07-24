"use server";

import { requireAdmin } from "@/lib/actions/_session";
import { setAppSettings } from "@/lib/actions/app-settings";
import { USEFUL_LIFE_KEY } from "@/lib/lifecycle/report";

/** บันทึกอายุใช้งานต่อหมวด (map: categoryCode → ปี as string). ค่าว่าง/≤0 = ตัดออก (ใช้ default) */
export async function saveLifecycleConfig(map: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    const clean: Record<string, number> = {};
    for (const [code, raw] of Object.entries(map)) {
      const n = Math.floor(Number(raw));
      if (Number.isFinite(n) && n > 0 && n <= 20) clean[code] = n;
    }
    return await setAppSettings({ [USEFUL_LIFE_KEY]: JSON.stringify(clean) });
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
