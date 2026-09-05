import { prisma } from "@/lib/prisma";
import { DESIGN_WORK_TYPES_KEY, parseDesignWorkTypes } from "./work-types";

/** อ่านรายการ "ลักษณะงาน" ที่แอดมินตั้งไว้ — ไม่เคยตั้ง = ได้ค่าเริ่มต้นจาก work-types.ts */
export async function getDesignWorkTypes(): Promise<string[]> {
  const row = await prisma.appSetting.findUnique({ where: { key: DESIGN_WORK_TYPES_KEY } });
  return parseDesignWorkTypes(row?.value ?? null);
}
