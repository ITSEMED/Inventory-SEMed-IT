"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import type { CustomFieldType } from "@prisma/client";

type ActionResult = { ok: boolean; error?: string };

export type CustomFieldRow = {
  id: number;
  categoryId: number;
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select";
  options: string[];
  required: boolean;
  active: boolean;
  sortOrder: number;
};

export async function listCustomFields(categoryCode: string): Promise<CustomFieldRow[]> {
  await requireCap("asset:write");
  const rows = await prisma.categoryCustomField.findMany({
    where: { category: { code: categoryCode } },
    orderBy: { sortOrder: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    categoryId: r.categoryId,
    key: r.key,
    label: r.label,
    type: r.type as CustomFieldRow["type"],
    options: r.options,
    required: r.required,
    active: r.active,
    sortOrder: r.sortOrder,
  }));
}

type UpsertInput = {
  id?: number;
  categoryCode: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
  required?: boolean;
  active?: boolean;
};

export async function upsertCustomField(input: UpsertInput): Promise<ActionResult & { id?: number }> {
  try {
    await requireCap("masterdata:manage");
    if (!input.label?.trim()) return { ok: false, error: "กรุณาระบุชื่อฟิลด์" };
    const isSelect = input.type === "select";
    const options = isSelect ? (input.options ?? []).map((o) => o.trim()).filter(Boolean) : [];
    if (isSelect && options.length === 0) return { ok: false, error: "กรุณาระบุตัวเลือกอย่างน้อย 1 รายการ" };

    if (input.id) {
      const existing = await prisma.categoryCustomField.findUnique({ where: { id: input.id } });
      if (!existing) return { ok: false, error: "ไม่พบฟิลด์นี้" };
      await prisma.categoryCustomField.update({
        where: { id: input.id },
        data: {
          label: input.label.trim(),
          type: input.type,
          options,
          required: input.required ?? existing.required,
          active: input.active ?? existing.active,
        },
      });
      revalidatePath("/settings");
      return { ok: true, id: input.id };
    }

    const category = await prisma.assetCategory.findUnique({ where: { code: input.categoryCode } });
    if (!category) return { ok: false, error: "ไม่พบหมวดอุปกรณ์" };

    const key = `cf_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
    const maxOrder = await prisma.categoryCustomField.aggregate({
      where: { categoryId: category.id },
      _max: { sortOrder: true },
    });
    const row = await prisma.categoryCustomField.create({
      data: {
        categoryId: category.id,
        key,
        label: input.label.trim(),
        type: input.type,
        options,
        required: input.required ?? false,
        active: input.active ?? true,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });
    revalidatePath("/settings");
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteCustomField(id: number): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    await prisma.categoryCustomField.delete({ where: { id } });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** จัดเรียงใหม่ตามลำดับ id ที่ส่งมา */
export async function reorderCustomFields(ids: number[]): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    await prisma.$transaction(
      ids.map((id, i) => prisma.categoryCustomField.update({ where: { id }, data: { sortOrder: i + 1 } }))
    );
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ตรวจ + ทำความสะอาดค่า custom field ก่อนบันทึกลง Asset.customData
 *
 * สำคัญ: ฟังก์ชันนี้ PRESERVE ค่าที่มีอยู่เดิม (`existing`) สำหรับ key ใดๆ ที่ยังมี def
 * (ไม่ว่า def นั้นจะ active หรือไม่) เพื่อไม่ให้การแก้ไข asset ลบค่าที่กรอกไว้ทิ้งไป
 * เมื่อ field ถูกปิดใช้งาน (inactive) หรือลบ def — ตรงตามคำสัญญาใน settings ("ข้อมูลที่กรอกไว้
 * จะไม่ถูกลบ แต่จะไม่แสดงผลอีก"). Key ที่ไม่มี def เหลืออยู่เลย (ลบ def ทิ้งจริงๆ) จะถูกตัดทิ้ง
 * เพราะไม่มีทางอ้างอิงกลับมาแสดงผลได้อีก.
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
