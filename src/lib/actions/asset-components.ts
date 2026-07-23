"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { parseDateInput } from "@/lib/utils";
import type { ComponentType } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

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
    await prisma.assetComponent.update({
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
      },
    });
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
    await prisma.assetComponent.update({
      where: { id },
      data: { status: "removed", removedDate: toDate(removedDate) ?? new Date() },
    });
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
    await prisma.assetComponent.update({
      where: { id },
      data: { status: "active", removedDate: null },
    });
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
    await prisma.assetComponent.delete({ where: { id } });
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
