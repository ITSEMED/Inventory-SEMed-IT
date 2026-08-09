import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * ตรวจ + ทำความสะอาดค่า custom field ก่อนบันทึกลง Asset.customData
 *
 * สำคัญ: ฟังก์ชันนี้ PRESERVE ค่าที่มีอยู่เดิม (`existing`) สำหรับ key ใดๆ ที่ยังมี def
 * (ไม่ว่า def นั้นจะ active หรือไม่) เพื่อไม่ให้การแก้ไข asset ลบค่าที่กรอกไว้ทิ้งไป
 * เมื่อ field ถูกปิดใช้งาน (inactive) หรือลบ def — ตรงตามคำสัญญาใน settings ("ข้อมูลที่กรอกไว้
 * จะไม่ถูกลบ แต่จะไม่แสดงผลอีก"). Key ที่ไม่มี def เหลืออยู่เลย (ลบ def ทิ้งจริงๆ) จะถูกตัดทิ้ง
 * เพราะไม่มีทางอ้างอิงกลับมาแสดงผลได้อีก.
 *
 * ⚠️ เหตุผลที่อยู่ไฟล์นี้ ไม่ใช่ actions/custom-fields.ts: ทุก `export` ในไฟล์ `"use server"`
 * กลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกได้ ตัวนี้ไม่มี guard ของตัวเอง (ผู้เรียกคือ action
 * ใน assets.ts ที่ตรวจสิทธิ์ไว้แล้ว) ถ้าปล่อยไว้ที่เดิมจะเปิดให้คนนอกยิงมาอ่านนิยาม custom field
 * ของทุกหมวดได้ — `import "server-only"` กันไม่ให้หลุดไปฝั่ง client ด้วย
 */
export async function validateAndCleanCustomData(
  categoryCode: string,
  incoming: Record<string, unknown> | null | undefined,
  existing?: Record<string, unknown> | null
): Promise<{ ok: true; data: Record<string, string> } | { ok: false; error: string }> {
  const defs = await prisma.categoryCustomField.findMany({ where: { category: { code: categoryCode } } });
  const defKeys = new Set(defs.map((d) => d.key));

  const result: Record<string, string> = {};
  if (existing) {
    for (const [k, v] of Object.entries(existing)) {
      if (defKeys.has(k) && v != null && String(v).trim()) result[k] = String(v).trim();
    }
  }
  if (incoming) {
    for (const [k, v] of Object.entries(incoming)) {
      if (!defKeys.has(k)) continue;
      const s = v == null ? "" : String(v).trim();
      if (s) result[k] = s;
      else delete result[k];
    }
  }

  for (const def of defs.filter((d) => d.active && d.required)) {
    if (!result[def.key]) return { ok: false as const, error: `กรุณากรอก "${def.label}"` };
  }

  return { ok: true as const, data: result };
}
