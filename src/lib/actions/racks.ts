"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { Prisma, type NetworkPortStatus, type NetworkPortMode } from "@prisma/client";
import { LOOKUP_TAGS } from "@/lib/lookups";

export type ActionResult = { success: boolean; error?: string; id?: number };

function revalidateAll() {
  revalidatePath("/network/racks");
  // เขียน Rack.location/NetworkPort.roomLabel ได้จากหลายจุดในไฟล์นี้ — เรียกกว้างๆ ที่นี่ที่เดียวง่ายกว่าแทรกทีละจุด
  updateTag(LOOKUP_TAGS.rackLocations);
  updateTag(LOOKUP_TAGS.portRoomLabels);
}

export async function createRack(input: { name: string; siteId: number; floorPlanId?: number | null; totalU?: number; location?: string | null; notes?: string | null }): Promise<ActionResult> {
  try {
    await requireCap("network:create");
    const name = input.name.trim();
    if (!name) return { success: false, error: "กรุณากรอกชื่อตู้ Rack" };
    // กันชื่อแร็คซ้ำในสาขาเดียวกัน (ชื่อซ้ำกันคนละสาขาไม่แปลก เช่นทุกสาขามี "Rack A") — Rack.name ไม่มี unique ใน schema
    const dup = await prisma.rack.findFirst({ where: { siteId: input.siteId, name: { equals: name, mode: "insensitive" } } });
    if (dup) return { success: false, error: `มีตู้ Rack ชื่อ "${dup.name}" อยู่แล้วในสาขานี้` };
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

/**
 * แก้ไขตู้ Rack — เดิมมีแค่เพิ่ม/ลบ ตั้งชื่อ/สาขา/จำนวน U ผิดต้องลบตู้ทิ้งสร้างใหม่ทั้งตู้
 * (ลบตู้ = อุปกรณ์ที่วางอยู่ถูกถอดออกด้วย ดู deleteRack) กันหด totalU ต่ำกว่าตำแหน่งอุปกรณ์ที่วางอยู่จริง
 * ไม่งั้นอุปกรณ์จะ "หลุดจอ" อยู่นอกผังที่วาดได้ (ผังหน้าตู้คำนวณตำแหน่งจาก totalU — lib/racks/rack-view.pure.ts)
 */
export async function updateRack(input: {
  id: number; name: string; siteId: number; totalU: number; location?: string | null; notes?: string | null;
}): Promise<ActionResult> {
  try {
    await requireCap("network:update");
    const name = input.name.trim();
    if (!name) return { success: false, error: "กรุณากรอกชื่อตู้ Rack" };
    const totalU = input.totalU && input.totalU > 0 ? input.totalU : 42;

    const [dup, devices] = await Promise.all([
      prisma.rack.findFirst({ where: { id: { not: input.id }, siteId: input.siteId, name: { equals: name, mode: "insensitive" } } }),
      prisma.rackDevice.findMany({ where: { rackId: input.id }, select: { startU: true, heightU: true } }),
    ]);
    if (dup) return { success: false, error: `มีตู้ Rack ชื่อ "${dup.name}" อยู่แล้วในสาขานี้` };
    const maxOccupiedU = devices.reduce((max, d) => Math.max(max, d.startU + d.heightU - 1), 0);
    if (totalU < maxOccupiedU) {
      return { success: false, error: `ลดขนาดเหลือ ${totalU}U ไม่ได้ — มีอุปกรณ์วางอยู่ถึงตำแหน่ง U${maxOccupiedU}` };
    }

    await prisma.rack.update({
      where: { id: input.id },
      data: { name, siteId: input.siteId, totalU, location: input.location?.trim() || null, notes: input.notes?.trim() || null },
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return { success: false, error: "ไม่พบตู้ Rack นี้" };
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteRack(id: number): Promise<ActionResult> {
  try {
    await requireCap("network:delete");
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
    await requireCap("network:create");
    const heightU = input.heightU && input.heightU > 0 ? input.heightU : 1;

    // เช็คตำแหน่งซ้อนทับ + สร้างแถว ต้องอยู่ในทรานแซกชันเดียวกันแบบ Serializable
    // ไม่งั้นสองคนเพิ่มอุปกรณ์ตำแหน่งเดียวกันพร้อมกัน จะเช็คผ่านทั้งคู่แล้ว insert ซ้อนทับกันได้จริง (race condition)
    let createdId: number;
    try {
      createdId = await prisma.$transaction(async (tx) => {
        const rack = await tx.rack.findUnique({ where: { id: input.rackId }, select: { totalU: true } });
        if (!rack) throw new Error("ไม่พบตู้ Rack");
        if (input.startU < 1 || input.startU + heightU - 1 > rack.totalU) throw new Error("ตำแหน่ง U เกินขนาดตู้");

        // อุปกรณ์จริง 1 ตัววางในตู้ได้ที่เดียว — @@unique([rackId, assetId]) กันแค่ซ้ำในตู้เดียวกัน
        // ไม่กันวางพร้อมกันคนละตู้ ถ้าไม่เช็คตรงนี้ผังจะบอกว่าอุปกรณ์ตัวเดียวอยู่ 2 ที่พร้อมกัน
        const elsewhere = await tx.rackDevice.findFirst({
          where: { assetId: input.assetId, rackId: { not: input.rackId } },
          include: { rack: { select: { name: true } } },
        });
        if (elsewhere) throw new Error(`อุปกรณ์นี้อยู่ในตู้ "${elsewhere.rack.name}" อยู่แล้ว — เอาออกจากตู้เดิมก่อน`);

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
    await requireCap("network:update");
    await prisma.rackDevice.delete({ where: { id } });
    revalidateAll();
    return { success: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2025") return { success: false, error: "อุปกรณ์นี้ถูกเอาออกจากตู้ไปแล้ว" };
    return { success: false, error: (e as Error).message };
  }
}

/** ลากอุปกรณ์ไปวางตำแหน่ง U ใหม่ — ถ้าตำแหน่งว่างก็ย้ายเฉยๆ ถ้าตรงกับอุปกรณ์อื่นพอดี (สูง U เท่ากัน) จะสลับตำแหน่งกัน */
export async function moveRackDevice(input: { deviceId: number; targetStartU: number }): Promise<ActionResult> {
  try {
    await requireCap("network:update");
    try {
      await prisma.$transaction(async (tx) => {
        const device = await tx.rackDevice.findUnique({ where: { id: input.deviceId } });
        if (!device) throw new Error("ไม่พบอุปกรณ์นี้ในตู้");
        const rack = await tx.rack.findUnique({ where: { id: device.rackId }, select: { totalU: true } });
        if (!rack) throw new Error("ไม่พบตู้ Rack");
        if (input.targetStartU < 1 || input.targetStartU + device.heightU - 1 > rack.totalU) throw new Error("ตำแหน่ง U เกินขนาดตู้");
        if (input.targetStartU === device.startU) return;

        const others = await tx.rackDevice.findMany({ where: { rackId: device.rackId, id: { not: device.id } } });
        const targetEnd = input.targetStartU + device.heightU - 1;
        const overlapping = others.filter((d) => input.targetStartU <= d.startU + d.heightU - 1 && d.startU <= targetEnd);

        if (overlapping.length === 0) {
          await tx.rackDevice.update({ where: { id: device.id }, data: { startU: input.targetStartU } });
          return;
        }
        if (overlapping.length === 1) {
          const other = overlapping[0];
          const exactMatch = other.startU === input.targetStartU && other.startU + other.heightU - 1 === targetEnd;
          if (exactMatch && other.heightU === device.heightU) {
            const originalStart = device.startU;
            await tx.rackDevice.update({ where: { id: device.id }, data: { startU: input.targetStartU } });
            await tx.rackDevice.update({ where: { id: other.id }, data: { startU: originalStart } });
            return;
          }
          throw new Error("ขนาด U ไม่เท่ากัน ไม่สามารถสลับตำแหน่งได้");
        }
        throw new Error("ตำแหน่งนี้ซ้อนทับกับอุปกรณ์มากกว่า 1 ชิ้น");
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { success: false, error: "มีคนแก้ไขตู้นี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      return { success: false, error: (e as Error).message };
    }
    revalidateAll();
    return { success: true };
  } catch (e) {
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
    await requireCap("network:update");

    // สถานะ/เครื่องปลายทางต้องสอดคล้องกัน — เดิมฟอร์มตั้งสองค่านี้อิสระกันได้ ทำให้บันทึก
    // "สถานะ: ว่าง" พร้อม "เครื่องปลายทาง: Server-01" ค้างไว้พร้อมกันได้ (ผังบอกว่าว่างแต่จริงๆ ยังผูกอยู่)
    const connectedAssetId = input.status === "in_use" ? (input.connectedAssetId ?? null) : null;

    // กันเครื่องเดียวถูกบันทึกว่า "เสียบอยู่" มากกว่า 1 พอร์ตพร้อมกัน — เดิมไม่เช็คเลย ช่างที่ตามสายจากพอร์ต
    // ผิดจะเจอข้อมูลขัดแย้งกัน (เครื่องปลายทางเดียวกันโผล่ 2 จุด) ไม่รู้จะเชื่อจุดไหน
    //
    // เดิม check (findFirst) กับ write (upsert) เป็นคนละ query แยกกัน ไม่มี transaction ป้องกัน —
    // ครอบด้วย Serializable เหมือน addRackDevice/moveRackDevice ข้างบนในไฟล์นี้ กัน race condition จริง
    try {
      await prisma.$transaction(async (tx) => {
        if (connectedAssetId != null) {
          const conflict = await tx.networkPort.findFirst({
            where: {
              connectedAssetId,
              NOT: { switchAssetId: input.switchAssetId, portNumber: input.portNumber },
            },
            include: { switchAsset: { select: { assetId: true, deviceName: true } } },
          });
          if (conflict) {
            throw new Error(`เครื่องนี้ถูกบันทึกว่าเสียบอยู่ที่พอร์ต ${conflict.portNumber} ของ ${conflict.switchAsset.assetId}${conflict.switchAsset.deviceName ? ` (${conflict.switchAsset.deviceName})` : ""} อยู่แล้ว`);
          }
        }

        await tx.networkPort.upsert({
          where: { switchAssetId_portNumber: { switchAssetId: input.switchAssetId, portNumber: input.portNumber } },
          create: {
            switchAssetId: input.switchAssetId, portNumber: input.portNumber,
            label: input.label?.trim() || null, wallJack: input.wallJack?.trim() || null,
            roomLabel: input.roomLabel?.trim() || null, connectedAssetId,
            status: input.status, portMode: input.portMode ?? null, vlanIds: input.vlanIds?.trim() || null,
            notes: input.notes?.trim() || null,
          },
          update: {
            label: input.label?.trim() || null, wallJack: input.wallJack?.trim() || null,
            roomLabel: input.roomLabel?.trim() || null, connectedAssetId,
            status: input.status, portMode: input.portMode ?? null, vlanIds: input.vlanIds?.trim() || null,
            notes: input.notes?.trim() || null,
          },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if ((e as { code?: string }).code === "P2034") return { success: false, error: "มีคนแก้ไขพอร์ตนี้พร้อมกัน กรุณาลองใหม่อีกครั้ง" };
      return { success: false, error: (e as Error).message };
    }
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * สลับตำแหน่งแสดงผล (slotIndex) ของพอร์ต 2 ช่องในกริด — ใช้ตอนลากพอร์ตให้ตรงกับเครื่องจริง
 * portNumber (identity/ข้อมูลจริง) ไม่เปลี่ยน สลับแค่ "ตำแหน่งที่แสดง" เท่านั้น
 */
export async function swapNetworkPortSlots(input: { switchAssetId: number; portNumberA: number; portNumberB: number }): Promise<ActionResult> {
  try {
    await requireCap("network:update");
    if (input.portNumberA === input.portNumberB) return { success: true };
    await prisma.$transaction(async (tx) => {
      const [a, b] = await Promise.all([
        tx.networkPort.findUnique({
          where: { switchAssetId_portNumber: { switchAssetId: input.switchAssetId, portNumber: input.portNumberA } },
          select: { slotIndex: true },
        }),
        tx.networkPort.findUnique({
          where: { switchAssetId_portNumber: { switchAssetId: input.switchAssetId, portNumber: input.portNumberB } },
          select: { slotIndex: true },
        }),
      ]);
      const slotA = a?.slotIndex ?? input.portNumberA - 1;
      const slotB = b?.slotIndex ?? input.portNumberB - 1;
      await tx.networkPort.upsert({
        where: { switchAssetId_portNumber: { switchAssetId: input.switchAssetId, portNumber: input.portNumberA } },
        create: { switchAssetId: input.switchAssetId, portNumber: input.portNumberA, status: "empty", slotIndex: slotB },
        update: { slotIndex: slotB },
      });
      await tx.networkPort.upsert({
        where: { switchAssetId_portNumber: { switchAssetId: input.switchAssetId, portNumber: input.portNumberB } },
        create: { switchAssetId: input.switchAssetId, portNumber: input.portNumberB, status: "empty", slotIndex: slotA },
        update: { slotIndex: slotA },
      });
    });
    revalidateAll();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
