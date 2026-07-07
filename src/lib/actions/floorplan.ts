"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "./_session";

type ActionResult = { success: boolean; error?: string; id?: number };

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** วางหมุดอุปกรณ์ลงบนแปลนชั้น (โยงกับ asset จริง) */
export async function addPlacement(
  floorPlanId: number,
  assetId: number,
  x: number,
  y: number,
  label?: string | null
): Promise<ActionResult> {
  try {
    await requireStaff();
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };

    const floor = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { id: true } });
    if (!floor) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true } });
    if (!asset) return { success: false, error: "ไม่พบอุปกรณ์" };

    const row = await prisma.devicePlacement.create({
      data: { floorPlanId, assetId, x: clamp01(x), y: clamp01(y), label: label?.trim() || null },
    });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ย้ายตำแหน่งหมุด */
export async function movePlacement(id: number, x: number, y: number): Promise<ActionResult> {
  try {
    await requireStaff();
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };
    await prisma.devicePlacement.update({ where: { id }, data: { x: clamp01(x), y: clamp01(y) } });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ชื่อห้องบนแปลน (เก็บเป็น override ตาม index) */
export async function renameRoom(floorPlanId: number, roomIndex: number, label: string): Promise<ActionResult> {
  try {
    await requireStaff();
    const fp = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { labelOverrides: true } });
    if (!fp) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    const ov: Record<string, string> = { ...((fp.labelOverrides as Record<string, string> | null) ?? {}) };
    const key = String(roomIndex);
    if (label.trim()) ov[key] = label.trim();
    else delete ov[key];
    await prisma.floorPlan.update({ where: { id: floorPlanId }, data: { labelOverrides: ov } });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบหมุด (ไม่ลบ asset) */
export async function removePlacement(id: number): Promise<ActionResult> {
  try {
    await requireStaff();
    await prisma.devicePlacement.delete({ where: { id } });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
