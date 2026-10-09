"use server";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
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
  { key: "color", label: "สี" },
  { key: "labelAttached", label: "ติด Label แล้ว" },
  { key: "deskPhone", label: "เบอร์โต๊ะ" },
  { key: "status", label: "สถานะ" },

  /* ── ฟิลด์ในตารางย่อย (allowlist เล็ก ๆ ไม่ใช่เฟรมเวิร์กทั่วไป) ──────────────
     สามตัวนี้เป็น "ต้นทางของการแจ้งเตือน" ที่ขาดหนักที่สุด แต่เดิมตั้งบังคับไม่ได้เลย
     เพราะ BASE_FIELD_KEYS มีแค่คอลัมน์บน Asset — วัดจากข้อมูลจริง:
       UPS มีวันเปลี่ยนแบต 2/63 · มือถือมีวันหมด SIM 0/70 · เครือข่ายมีวันต่อ SIM 4/77
     แจ้งเตือน UPS/SIM จึงแทบไม่มีข้อมูลให้ทำงาน ตราบใดที่ไม่มีอะไรบังคับให้กรอก
     ⚠️ เพิ่มได้เฉพาะฟิลด์ที่ฟอร์มมีช่องให้กรอกจริง ไม่งั้นจะบังคับสิ่งที่กรอกไม่ได้ */
  { key: "nextBatteryChangeDate", label: "วันเปลี่ยนแบต UPS ครั้งถัดไป" },
  { key: "simExpiry", label: "วันหมดอายุ SIM" },
  { key: "simRenewalDate", label: "วันต่ออายุ SIM (อุปกรณ์เครือข่าย)" },
];

/** ฟิลด์ในตารางย่อย → หมวดที่มีช่องนั้นจริง (บังคับในหมวดอื่นคือบังคับสิ่งที่กรอกไม่ได้) */
const SUB_FIELD_CATEGORIES: Record<string, string[]> = {
  nextBatteryChangeDate: ["05"],
  simExpiry: ["07", "09"],
  simRenewalDate: ["13"],
};
const KEY_SET = new Set(BASE_FIELD_KEYS.map((f) => f.key));

export type FieldDefRow = { fieldKey: string; labelOverride: string | null; visible: boolean; required: boolean; sortOrder: number };
export type ResolvedFieldConfig = Record<string, { label: string; visible: boolean; required: boolean; sortOrder: number }>;

async function catId(categoryCode: string): Promise<number | null> {
  const c = await prisma.assetCategory.findUnique({ where: { code: categoryCode }, select: { id: true } });
  return c?.id ?? null;
}

export async function listFieldDefs(categoryCode: string): Promise<FieldDefRow[]> {
  await requireCap("asset:update");
  const rows = await prisma.categoryFieldDef.findMany({ where: { category: { code: categoryCode } } });
  return rows.map((r) => ({ fieldKey: r.fieldKey, labelOverride: r.labelOverride, visible: r.visible, required: r.required, sortOrder: r.sortOrder }));
}

export async function resolveBaseFieldConfig(categoryCode: string): Promise<ResolvedFieldConfig> {
  await requireCap("asset:update");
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
    const op = await requireCap("masterdata:manage");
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
    await logAudit({ entity: "field_def", entityRef: `${input.categoryCode}:${input.fieldKey}`, action: "update", byEmail: op.email, summary: `ตั้งค่าช่องพื้นฐาน ${input.fieldKey} ของหมวด ${input.categoryCode}: ${JSON.stringify(data)}` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export async function reorderFieldDefs(input: { categoryCode: string; orderedKeys: string[] }): Promise<ActionResult> {
  try {
    const op = await requireCap("masterdata:manage");
    const id = await catId(input.categoryCode);
    if (id == null) return { ok: false, error: "ไม่พบหมวด" };
    await prisma.$transaction(input.orderedKeys.filter((k) => KEY_SET.has(k)).map((k, i) =>
      prisma.categoryFieldDef.upsert({
        where: { categoryId_fieldKey: { categoryId: id, fieldKey: k } },
        create: { categoryId: id, fieldKey: k, sortOrder: i },
        update: { sortOrder: i },
      })
    ));
    await logAudit({ entity: "field_def", entityRef: input.categoryCode, action: "update", byEmail: op.email, summary: `จัดลำดับช่องพื้นฐานของหมวด ${input.categoryCode}` });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/**
 * ตรวจช่องบังคับ
 *
 * `before` = ค่าเดิมของแถว (ส่งเฉพาะตอนแก้ไข) — ถ้าช่องนั้น**เดิมก็ว่างอยู่แล้ว** จะไม่บล็อก
 *
 * เหตุผล: ข้อมูลที่นำเข้ามามีช่องว่างเยอะมาก (ไม่มี Serial 43% · ไม่มีวันหมดประกัน 46%)
 * ถ้าบังคับตอนแก้ไขด้วย คนที่แค่จะมาแก้ "สถานที่" ของเครื่องเก่าจะบันทึกไม่ได้เลย
 * จนกว่าจะไปหาเลข Serial มากรอก — เท่ากับลงโทษคนที่พยายามแก้ข้อมูลให้ดีขึ้น
 * สิ่งที่กฎนี้ควรห้ามคือ "ทำให้ช่องที่เคยมีค่ากลายเป็นว่าง" กับ "สร้างใหม่โดยไม่กรอก" ซึ่งยังห้ามอยู่
 */
export async function validateBaseRequired(
  categoryCode: string,
  data: Record<string, unknown>,
  before?: Record<string, unknown>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = await resolveBaseFieldConfig(categoryCode);
  const filled = (v: unknown) => v != null && String(v).trim() !== "";
  for (const f of BASE_FIELD_KEYS) {
    if (!(f.key in data)) continue;
    if (f.key === "screenSize" && !["02", "08"].includes(categoryCode)) continue;
    if (f.key === "deskPhone" && categoryCode !== "06") continue;
    const only = SUB_FIELD_CATEGORIES[f.key];
    if (only && !only.includes(categoryCode)) continue;
    const c = cfg[f.key];
    if (c.required && c.visible && !filled(data[f.key])) {
      if (before && !filled(before[f.key])) continue;
      return { ok: false, error: `กรุณากรอก "${c.label}"` };
    }
  }
  return { ok: true };
}
