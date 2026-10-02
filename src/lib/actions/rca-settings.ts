"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { RCA_SETTINGS_KEY } from "@/lib/rca/settings-key";
import { parseRcaSettings, type RcaSettings } from "@/lib/rca/rca.pure";

/** บันทึกตั้งค่า RCA (หมวดก้างปลา + เกณฑ์ "ควรทำ RCA"/เกิดซ้ำหลังปิด) — แอดมินเท่านั้น · ผ่าน parseRcaSettings เพื่อ clamp ค่าก่อนเก็บ */
export async function saveRcaSettings(input: RcaSettings): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const op = await requireAdmin();
    const clean = parseRcaSettings(input);
    await prisma.appSetting.upsert({
      where: { key: RCA_SETTINGS_KEY },
      update: { value: JSON.stringify(clean) },
      create: { key: RCA_SETTINGS_KEY, value: JSON.stringify(clean) },
    });
    await logAudit({ entity: "rca_settings", entityId: 0, entityRef: RCA_SETTINGS_KEY, action: "update", byEmail: op.email, summary: "แก้ตั้งค่า RCA" });
    revalidatePath("/settings/rca");
    revalidatePath("/rca", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
