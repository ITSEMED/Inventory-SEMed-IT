"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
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
  await requireCap("asset:update");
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
    const op = await requireCap("masterdata:manage");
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
      await logAudit({ entity: "custom_field", entityId: input.id, entityRef: input.label.trim(), action: "update", byEmail: op.email, summary: `แก้ไขฟิลด์เพิ่มเติม "${existing.label}" → "${input.label.trim()}" (${input.type})` });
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
    await logAudit({ entity: "custom_field", entityId: row.id, entityRef: row.label, action: "create", byEmail: op.email, summary: `เพิ่มฟิลด์เพิ่มเติม "${row.label}" (${row.type}) ในหมวด ${input.categoryCode}` });
    revalidatePath("/settings");
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteCustomField(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    const gone = await prisma.categoryCustomField.delete({ where: { id } });
    await logAudit({ entity: "custom_field", entityId: id, entityRef: gone.label, action: "delete", byEmail: op.email, summary: `ลบฟิลด์เพิ่มเติม "${gone.label}"` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** จัดเรียงใหม่ตามลำดับ id ที่ส่งมา */
export async function reorderCustomFields(ids: number[]): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    await prisma.$transaction(
      ids.map((id, i) => prisma.categoryCustomField.update({ where: { id }, data: { sortOrder: i + 1 } }))
    );
    await logAudit({ entity: "custom_field", action: "update", byEmail: op.email, summary: `จัดลำดับฟิลด์เพิ่มเติม ${ids.length} รายการ` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
