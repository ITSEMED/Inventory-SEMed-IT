"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { SIGNATURE_STYLE_KEY, clampSmooth, smoothLabel, type SignatureStyle } from "@/lib/signature-ink.pure";

/** บันทึกการปรับเส้นลายเซ็นทั้งระบบ — กล่องเซ็นทุกจุดอ่านค่านี้ผ่าน /api/signature-style ตอนเปิดหน้า */
export async function saveSignatureStyle(input: SignatureStyle): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireAdmin();
    if (typeof input?.pen !== "boolean" || !Number.isFinite(input?.smooth)) {
      return { ok: false, error: "ค่าที่ส่งมาไม่ถูกต้อง" };
    }
    const value: SignatureStyle = { smooth: clampSmooth(input.smooth), pen: input.pen };
    await prisma.appSetting.upsert({
      where: { key: SIGNATURE_STYLE_KEY },
      update: { value: JSON.stringify(value) },
      create: { key: SIGNATURE_STYLE_KEY, value: JSON.stringify(value) },
    });
    await logAudit({
      entity: "app_setting", entityRef: SIGNATURE_STYLE_KEY, action: "update", byEmail: op.email,
      summary: `ตั้งการปรับเส้นลายเซ็น: ความเนียน ${smoothLabel(value.smooth)} (${value.smooth}%) · เส้นหนาบางตามความเร็ว ${value.pen ? "เปิด" : "ปิด"}`,
    });
    revalidatePath("/settings/signature-style");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
