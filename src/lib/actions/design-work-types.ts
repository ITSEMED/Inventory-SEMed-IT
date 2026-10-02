"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { DESIGN_WORK_TYPES_KEY, normalizeDesignWorkTypes } from "@/lib/design/work-types";

/**
 * บันทึกรายการ "ลักษณะงาน" ของฟอร์มขอผลิตงานกราฟิก — เก็บเป็น JSON array ใน AppSetting
 * (ไม่มีตารางแยก เพราะเป็นแค่รายการข้อความไม่มีข้อมูลประกอบรายตัวเลย แพทเทิร์นเดียวกับ
 * การจับคู่ SKU ของ M365 ที่ `saveM365SkuMapping`)
 *
 * งานเก่าที่เคยเลือกค่าที่ถูกลบไปแล้วไม่กระทบ — `DesignRequest.workType` เก็บเป็นข้อความอิสระ
 * รายการนี้คุมแค่ตัวเลือกในฟอร์มของ "คำร้องใบใหม่" เท่านั้น
 */
export async function saveDesignWorkTypes(list: string[]): Promise<{ ok: boolean; error?: string }> {
  try {
    const op = await requireCap("masterdata:update");
    const clean = normalizeDesignWorkTypes(list);
    if (clean.length === 0) return { ok: false, error: "ต้องมีอย่างน้อย 1 ตัวเลือก" };
    if (clean.some((x) => x.length > 60)) return { ok: false, error: "ชื่อตัวเลือกยาวเกิน 60 ตัวอักษร" };
    const value = JSON.stringify(clean);
    await prisma.appSetting.upsert({
      where: { key: DESIGN_WORK_TYPES_KEY },
      update: { value },
      create: { key: DESIGN_WORK_TYPES_KEY, value },
    });
    await logAudit({
      entity: "app_setting",
      entityRef: DESIGN_WORK_TYPES_KEY,
      action: "update",
      summary: `แก้ไขตัวเลือกลักษณะงานกราฟิก (${clean.length} รายการ): ${clean.join(", ")}`,
      byEmail: op.email,
    });
    revalidatePath("/settings/design-work-types");
    revalidatePath("/design-request");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
