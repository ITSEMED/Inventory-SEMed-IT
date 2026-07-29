"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { Prisma, type NetworkPortStatus, type NetworkPortMode } from "@prisma/client";

export type ActionResult = { success: boolean; error?: string; id?: number };

function revalidateAll() {
  revalidatePath("/network/racks");
}

export async function createRack(input: { name: string; siteId: number; floorPlanId?: number | null; totalU?: number; location?: string | null; notes?: string | null }): Promise<ActionResult> {
  try {
    await requireCap("network:write");
    const name = input.name.trim();
    if (!name) return { success: false, error: "กรุณากรอกชื่อตู้ Rack" };
    const created = await prisma.rack.create({
      data: {
        name, siteId: input.siteId, floorPlanId: input.floorPlanId ?? null,
        totalU: input.totalU && input.totalU > 0 ? input.totalU : 42,
        location: input.location?.trim() || null, notes: input.notes?.trim() || null,
      },
      select: { id: true },
    });
    revalidateAll();
    return { success: true, id: created.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteRack(id: number): Promise<ActionResult> {
  try {
    await requireCap("network:write");
    await prisma.rack.delete({ where: { id } });
    revalidateAll();
    return { success: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return { success: false, error: "ตู้ Rack นี้ถูกลบไปแล้ว" };
    return { success: false, error: (e as Error).message };
  }
}

export async function addRackDevice(input: { rackId: number; assetId: number; startU: number; heightU?: number }): Promise<ActionResult> {
  try {
    await requireCap("network:write");
    const heightU = input.heightU && input.heightU > 0 ? input.heightU : 1;

    // เช็คตำแหน่งซ้อนทับ + สร้างแถว ต้องอยู่ในทรานแซกชันเดียวกันแบบ Serializable
    // ไม่งั้นสองคนเพิ่มอุปกรณ์ตำแหน่งเดียวกันพร้อมกัน จะเช็คผ่านทั้งคู่แล้ว insert ซ้อนทับกันได้จริง (race condition)
    let createdId: number;
    try {
      createdId = await prisma.$transaction(async (tx) => {
        const rack = await tx.rack.findUnique({ where: { id: input.rackId }, select: { totalU: true } });
        if (!rack) throw new Error("ไม่พบตู้ Rack");
        if (input.startU < 1 || input.startU + heightU - 1 > rack.totalU) throw new Error("ตำแหน่ง U เกินขนาดตู้");

        const existing = await tx.rackDevice.findMany({ where: { rackId: input.rackId }, select: { startU: true, heightU: true } });
        const overlap = existing.some((d) => input.startU <= d.startU + d.heightU - 1 && d.startU <= input.startU + heightU - 1);
        if (overlap) throw new Error("ตำแหน่งนี้ซ้อนทับกับอุปกรณ์อื่นในตู้แล้ว");

        const created = await tx.rackDevice.create({
          data: { rackId: input.rackId, assetId: input.assetId, startU: input.startU, heightU },
          select: { id: true },
        });
        return created.id;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { success: false, error: "มีคนแก้ไขตู้นี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      if ((e as { code?: string }).code === "P2002") return { success: false, error: "อุปกรณ์นี้อยู่ในตู้นี้แล้ว" };
      return { success: false, error: (e as Error).message };
    }
    revalidateAll();
    return { success: true, id: createdId };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function removeRackDevice(id: number): Promise<ActionResult> {
  try {
    await requireCap("network:write");
    await prisma.rackDevice.delete({ where: { id } });
    revalidateAll();
    return { success: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return { success: false, error: "อุปกรณ์นี้ถูกเอาออกจากตู้ไปแล้ว" };
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้ง/แก้ปลายทางของพอร์ตสวิตช์ 1 พอร์ต — สร้างแถวใหม่ถ้ายังไม่เคยตั้งค่าพอร์ตนี้มาก่อน (upsert ตาม unique [switchAssetId, portNumber]) */
export async function upsertNetworkPort(input: {
  switchAssetId: number; portNumber: number; label?: string | null;
  wallJack?: string | null; roomLabel?: string | null; connectedAssetId?: number | null;
  status: NetworkPortStatus; portMode?: NetworkPortMode | null; vlanIds?: string | null; notes?: string | null;
}): Promise<ActionResult> {
  try {
    await requireCap("network:write");
    await prisma.networkPort.upsert({
      where: { switchAssetId_portNumber: { switchAssetId: input.switchAssetId, portNumber: input.portNumber } },
      create: {
        switchAssetId: input.switchAssetId, portNumber: input.portNumber,
        label: input.label?.trim() || null, wallJack: input.wallJack?.trim() || null,
        roomLabel: input.roomLabel?.trim() || null, connectedAssetId: input.connectedAssetId ?? null,
        status: input.status, portMode: input.portMode ?? null, vlanIds: input.vlanIds?.trim() || null,
        notes: input.notes?.trim() || null,
      },
      update: {
        label: input.label?.trim() || null, wallJack: input.wallJack?.trim() || null,
        roomLabel: input.roomLabel?.trim() || null, connectedAssetId: input.connectedAssetId ?? null,
        status: input.status, portMode: input.portMode ?? null, vlanIds: input.vlanIds?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
