"use server";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { revalidatePath } from "next/cache";

type ActionResult = { ok: boolean; error?: string };

/**
 * ช่อง built-in ที่จัดการได้ (base grid) — ลำดับ canonical
 * NB: ห้าม export — ไฟล์นี้เป็น "use server" ซึ่ง export ได้เฉพาะ async function
 * (prod build จะพัง "can only export async functions, found object" · dev ยอมเงียบ ๆ)
 */
const BASE_FIELD_KEYS: { key: string; label: string }[] = [
  { key: "deviceName", label: "ชื่ออุปกรณ์" },
  { key: "itemType", label: "ประเภท" },
  { key: "brand", label: "ยี่ห้อ" },
  { key: "series", label: "รุ่น / Series" },
  { key: "serialNo", label: "Serial No." },
  { key: "location", label: "สถานที่" },
  { key: "dateAdded", label: "วันที่เพิ่ม" },
  { key: "warrantyEnd", label: "ประกันหมด" },
  { key: "purchasePrice", label: "ราคา" },
  { key: "vendorName", label: "ผู้ขาย/Vendor" },
  { key: "screenSize", label: "ขนาดหน้าจอ (นิ้ว)" },
  { key: "deskPhone", label: "เบอร์โต๊ะ" },
  { key: "status", label: "สถานะ" },
];
const KEY_SET = new Set(BASE_FIELD_KEYS.map((f) => f.key));

export type FieldDefRow = { fieldKey: string; labelOverride: string | null; visible: boolean; required: boolean; sortOrder: number };
export type ResolvedFieldConfig = Record<string, { label: string; visible: boolean; required: boolean; sortOrder: number }>;

async function catId(categoryCode: string): Promise<number | null> {
  const c = await prisma.assetCategory.findUnique({ where: { code: categoryCode }, select: { id: true } });
  return c?.id ?? null;
}

export async function listFieldDefs(categoryCode: string): Promise<FieldDefRow[]> {
  await requireCap("asset:write");
  const rows = await prisma.categoryFieldDef.findMany({ where: { category: { code: categoryCode } } });
  return rows.map((r) => ({ fieldKey: r.fieldKey, labelOverride: r.labelOverride, visible: r.visible, required: r.required, sortOrder: r.sortOrder }));
}

export async function resolveBaseFieldConfig(categoryCode: string): Promise<ResolvedFieldConfig> {
  await requireCap("asset:write");
  const defs = await prisma.categoryFieldDef.findMany({ where: { category: { code: categoryCode } } });
  const byKey = new Map(defs.map((d) => [d.fieldKey, d]));
  const out: ResolvedFieldConfig = {};
  BASE_FIELD_KEYS.forEach((f, i) => {
    const d = byKey.get(f.key);
    out[f.key] = {
      label: d?.labelOverride?.trim() || f.label,
      visible: d?.visible ?? true,
      required: d?.required ?? false,
      sortOrder: d?.sortOrder ?? i,
    };
  });
  return out;
}

export async function upsertFieldDef(input: { categoryCode: string; fieldKey: string; labelOverride?: string | null; visible?: boolean; required?: boolean; sortOrder?: number }): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    if (!KEY_SET.has(input.fieldKey)) return { ok: false, error: "ช่องไม่ถูกต้อง" };
    const id = await catId(input.categoryCode);
    if (id == null) return { ok: false, error: "ไม่พบหมวด" };
    const data = {
      ...(input.labelOverride !== undefined ? { labelOverride: input.labelOverride?.trim() || null } : {}),
      ...(input.visible !== undefined ? { visible: input.visible } : {}),
      ...(input.required !== undefined ? { required: input.required } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    };
    await prisma.categoryFieldDef.upsert({
      where: { categoryId_fieldKey: { categoryId: id, fieldKey: input.fieldKey } },
      create: { categoryId: id, fieldKey: input.fieldKey, ...data, visible: input.visible ?? true, required: input.required ?? false, sortOrder: input.sortOrder ?? 0 },
      update: data,
    });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function reorderFieldDefs(input: { categoryCode: string; orderedKeys: string[] }): Promise<ActionResult> {
  try {
    await requireCap("masterdata:manage");
    const id = await catId(input.categoryCode);
    if (id == null) return { ok: false, error: "ไม่พบหมวด" };
    await prisma.$transaction(input.orderedKeys.filter((k) => KEY_SET.has(k)).map((k, i) =>
      prisma.categoryFieldDef.upsert({
        where: { categoryId_fieldKey: { categoryId: id, fieldKey: k } },
        create: { categoryId: id, fieldKey: k, sortOrder: i },
        update: { sortOrder: i },
      })
    ));
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function validateBaseRequired(categoryCode: string, data: Record<string, unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = await resolveBaseFieldConfig(categoryCode);
  for (const f of BASE_FIELD_KEYS) {
    if (!(f.key in data)) continue;               // partial patch: don't require a field not being set
    if (f.key === "screenSize" && !["02", "08"].includes(categoryCode)) continue;
    if (f.key === "deskPhone" && categoryCode !== "06") continue;
    const c = cfg[f.key];
    if (c.required && c.visible) {
      const v = data[f.key];
      if (v == null || String(v).trim() === "") return { ok: false, error: `กรุณากรอก "${c.label}"` };
    }
  }
  return { ok: true };
}
