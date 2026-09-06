"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireStaff } from "./_session";
import { parseDateInput } from "@/lib/utils";
import { SPEC_FIELD_BY_COMPONENT_TYPE } from "@/lib/asset-component-spec";
import { syncComponentSpec } from "@/lib/assets/component-spec-sync";
import type { ComponentType } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

/** ประเภทชิ้นส่วนที่ active อยู่ใน BOM ของเครื่องนี้ แปลงเป็นชื่อฟิลด์สเปคเครื่องที่ตรงกันแล้ว (unique) —
 * ใช้ตัดสินว่าช่องไหนในฟอร์มแก้ไขอุปกรณ์ควรเป็น read-only (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) */
export async function listActiveComponentSpecFields(assetId: number): Promise<string[]> {
  await requireStaff();
  const rows = await prisma.assetComponent.findMany({
    where: { assetId, status: "active" },
    select: { componentType: true },
    distinct: ["componentType"],
  });
  const fields = rows.map((r) => SPEC_FIELD_BY_COMPONENT_TYPE[r.componentType]).filter((f): f is NonNullable<typeof f> => !!f);
  return [...new Set(fields)];
}

const COMPONENT_TH: Record<string, string> = {
  cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
  psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
};

/** ชิ้นส่วนที่ยังติดอยู่ในเครื่อง (status=active) — ใช้เลือกตอนผูกใบซ่อมย้อนหลังเข้ากับชิ้นส่วนใดชิ้นหนึ่ง */
export async function listActiveComponents(assetId: number): Promise<{ id: number; label: string; serialNo: string | null }[]> {
  await requireStaff();
  const rows = await prisma.assetComponent.findMany({
    where: { assetId, status: "active" },
    select: { id: true, componentType: true, brand: true, model: true, serialNo: true },
    orderBy: { installedDate: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    label: [COMPONENT_TH[r.componentType] ?? r.componentType, r.brand, r.model].filter(Boolean).join(" "),
    serialNo: r.serialNo,
  }));
}

function toDate(v?: string | null): Date | null | undefined {
  if (v === undefined) return undefined;
  if (!v) return null;
  const d = parseDateInput(v);
  return d;
}

type ComponentInput = {
  componentType: string;
  brand?: string | null;
  model?: string | null;
  serialNo?: string | null;
  spec?: string | null;
  purchaseDate?: string | null;
  warrantyEnd?: string | null;
  warrantyAdvice?: string | null;
  price?: number | null;
  vendorId?: number | null;
  installedDate?: string | null;
  notes?: string | null;
};

/** เพิ่มชิ้นส่วนคอมพิวเตอร์ (BOM) — ใช้กับเครื่อง custom build ที่แต่ละชิ้นมีประกัน/serial ต่างกัน */
export async function addComponent(input: ComponentInput & { assetId: number }): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    await prisma.assetComponent.create({
      data: {
        assetId: input.assetId,
        componentType: input.componentType as ComponentType,
        brand: input.brand || null,
        model: input.model || null,
        serialNo: input.serialNo || null,
        spec: input.spec || null,
        purchaseDate: toDate(input.purchaseDate) ?? null,
        warrantyEnd: toDate(input.warrantyEnd) ?? null,
        warrantyAdvice: input.warrantyAdvice || null,
        price: input.price != null ? input.price : null,
        vendorId: input.vendorId ?? null,
        installedDate: toDate(input.installedDate) ?? new Date(),
        notes: input.notes || null,
        status: "active",
      },
    });
    await syncComponentSpec(prisma, input.assetId, input.componentType as ComponentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ไขข้อมูลชิ้นส่วน (แก้ typo, อัปเดตประกัน ฯลฯ) */
export async function updateComponent(id: number, input: ComponentInput): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const before = await prisma.assetComponent.findUnique({ where: { id }, select: { componentType: true } });
    const row = await prisma.assetComponent.update({
      where: { id },
      data: {
        componentType: input.componentType as ComponentType,
        brand: input.brand || null,
        model: input.model || null,
        serialNo: input.serialNo || null,
        spec: input.spec || null,
        purchaseDate: toDate(input.purchaseDate) ?? null,
        warrantyEnd: toDate(input.warrantyEnd) ?? null,
        warrantyAdvice: input.warrantyAdvice || null,
        price: input.price != null ? input.price : null,
        vendorId: input.vendorId ?? null,
        installedDate: toDate(input.installedDate) ?? undefined,
        notes: input.notes || null,
        // แก้ผ่านฟอร์มนี้ = คนยืนยันข้อมูลเองแล้ว ล็อกไม่ให้ agent sync เขียนทับ brand/model/spec อีก
        // (ดู asset-link.ts) — กันเคสจริง: agent อ่าน RAM brand ได้แค่โค้ดดิบ WMI เช่น "0x0000"
        // คนแก้เป็นชื่อจริงแล้วโดนสแกนรอบถัดไปเขียนทับกลับเป็นโค้ดดิบซ้ำทุกวัน
        autoSyncLocked: true,
      },
    });
    // sync ทั้งประเภทใหม่ (สเปคที่เพิ่งแก้) และประเภทเดิม (เผื่อย้ายออกจากประเภทนั้น ค่าที่รวมไว้ต้องคำนวณใหม่
    // โดยไม่มีแถวนี้แล้ว) — ถ้าไม่เปลี่ยนประเภทเลยก็แค่ sync ซ้ำอันเดียว ไม่มีผลเสีย
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    if (before && before.componentType !== row.componentType) {
      await syncComponentSpec(prisma, row.assetId, before.componentType);
    }
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ถอดชิ้นส่วนออกจากเครื่อง (เก็บประวัติไว้) — เช่น เปลี่ยน SSD ลูกเก่าถูกถอดออก */
export async function markComponentRemoved(id: number, removedDate?: string | null): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const row = await prisma.assetComponent.update({
      where: { id },
      data: { status: "removed", removedDate: toDate(removedDate) ?? new Date() },
    });
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** คืนสถานะชิ้นส่วนเป็น active (แก้ไขกรณีถอดผิด) */
export async function reactivateComponent(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const row = await prisma.assetComponent.update({
      where: { id },
      data: { status: "active", removedDate: null },
    });
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบข้อมูลชิ้นส่วนถาวร — ใช้เฉพาะกรณีบันทึกผิดพลาดเท่านั้น (ไม่ใช่กรณีถอดออกจริง ให้ใช้ markComponentRemoved) */
export async function deleteComponent(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const row = await prisma.assetComponent.delete({ where: { id } });
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
