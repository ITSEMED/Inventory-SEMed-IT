/**
 * ตัวเลือก "ลักษณะงาน" ของคำร้องงานกราฟิก — เก็บใน `AppSetting` คีย์ `design_work_types`
 * (JSON array ของสตริง) แอดมินเพิ่ม/แก้/ลบเองได้ที่ `/settings/design-work-types` โดยไม่ต้อง deploy
 * ค่าใน DB ว่าง/ยังไม่เคยตั้ง = ใช้ `DEFAULT_DESIGN_WORK_TYPES` ด้านล่างแทน
 *
 * ไฟล์นี้ต้องไม่ import อะไรเลย (โดยเฉพาะ prisma) — client component (`design-request-form.tsx`)
 * และ server ใช้ร่วมกัน ตัวอ่านจาก DB จริงอยู่ที่ `work-types-server.ts` แยกต่างหาก
 * (ถ้าเอา prisma มาไว้ไฟล์นี้ โมดูลฝั่ง Node จะถูกดึงลง client bundle — client-boundary.test.ts จับได้)
 */
export const DESIGN_WORK_TYPES_KEY = "design_work_types";

export const DEFAULT_DESIGN_WORK_TYPES = ["ป้ายไวนิล", "อินโฟกราฟิค", "โปสเตอร์", "อื่นๆ"];

/** แปลงค่าดิบจาก AppSetting เป็นรายการที่ใช้ได้จริง — ตัดช่องว่าง/ค่าซ้ำ/ค่าว่างทิ้งเสมอ */
export function parseDesignWorkTypes(raw: string | null | undefined): string[] {
  if (!raw) return [...DEFAULT_DESIGN_WORK_TYPES];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [...DEFAULT_DESIGN_WORK_TYPES];
  }
  if (!Array.isArray(parsed)) return [...DEFAULT_DESIGN_WORK_TYPES];
  const out = normalizeDesignWorkTypes(parsed.filter((x): x is string => typeof x === "string"));
  return out.length > 0 ? out : [...DEFAULT_DESIGN_WORK_TYPES];
}

/** ตัดช่องว่างหัวท้าย ทิ้งค่าว่าง และตัดค่าซ้ำ (คงลำดับที่แอดมินจัดไว้) */
export function normalizeDesignWorkTypes(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const t = item.trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}
