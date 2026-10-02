"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

type ActionResult = { success: boolean; error?: string; count?: number };

export type RoomOption = {
  id: number;
  label: string;      // "ชั้น 2 · ห้องบัญชี"
  siteId: number;
  floorNo: number;
};

/**
 * ห้องทั้งหมดที่ผูกอุปกรณ์ได้ — เฉพาะ kind = "room" และ assignable = true
 * (stair/lift/open/void/label เป็นแค่รูปวาดบนแปลน ไม่ใช่ห้องที่มีของตั้งอยู่ · assignable=false คือ
 * ห้องที่มีอยู่จริงแต่ตั้งใจไม่ให้เลือกเป็นที่เก็บอุปกรณ์ เช่น ห้องน้ำ — ดู FloorRoom.assignable)
 */
export async function listRoomOptions(siteId?: number | null): Promise<RoomOption[]> {
  await requireCap("asset:update");
  const rooms = await prisma.floorRoom.findMany({
    where: {
      kind: "room",
      assignable: true,
      ...(siteId != null ? { floorPlan: { siteId } } : {}),
    },
    select: {
      id: true, label: true,
      floorPlan: { select: { siteId: true, floorNo: true, name: true } },
    },
    orderBy: [{ floorPlan: { floorNo: "asc" } }, { sortOrder: "asc" }],
  });
  return rooms.map((r) => ({
    id: r.id,
    label: `${r.floorPlan.name} · ${r.label ?? "(ไม่ตั้งชื่อ)"}`,
    siteId: r.floorPlan.siteId,
    floorNo: r.floorPlan.floorNo,
  }));
}

/**
 * กรอกห้องให้อุปกรณ์ทั้งแผนกในครั้งเดียว — ตัวลดต้นทุนหลักของฟีเจอร์นี้
 * (ไม่งั้นต้องไล่กรอกทีละตัวเกือบพันรายการ)
 *
 * onlyEmpty = true (ค่าเริ่มต้น) → ไม่ทับของที่กรอกไว้แล้ว ทำให้กดซ้ำได้อย่างปลอดภัย
 */
export async function bulkAssignRoomByDepartment(input: {
  departmentId: number;
  siteId?: number | null;
  floorRoomId: number;
  onlyEmpty?: boolean;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("masterdata:manage");
    if (!input.departmentId || Number.isNaN(input.departmentId)) return { success: false, error: "กรุณาเลือกแผนกก่อน" };
    if (!input.floorRoomId || Number.isNaN(input.floorRoomId)) return { success: false, error: "กรุณาเลือกห้องก่อน" };
    const onlyEmpty = input.onlyEmpty ?? true;

    const room = await prisma.floorRoom.findUnique({
      where: { id: input.floorRoomId },
      select: { id: true, label: true, floorPlan: { select: { siteId: true, name: true } } },
    });
    if (!room) return { success: false, error: "ไม่พบห้องนี้" };

    // กันผูกข้ามอาคาร — ห้อง "บัญชี ชั้น 2" ของอาคาร 111 กับ 115 คนละห้องกัน
    if (input.siteId != null && room.floorPlan.siteId !== input.siteId) {
      return { success: false, error: "ห้องที่เลือกไม่ได้อยู่ในอาคารเดียวกับที่กรองไว้" };
    }

    const res = await prisma.asset.updateMany({
      where: {
        departmentId: input.departmentId,
        status: { in: ["active", "spare"] },
        ...(input.siteId != null ? { siteId: input.siteId } : {}),
        ...(onlyEmpty ? { floorRoomId: null } : {}),
      },
      data: { floorRoomId: input.floorRoomId },
    });

    if (res.count > 0) {
      await logAudit({
        entity: "asset",
        entityId: input.floorRoomId,
        action: "update",
        byEmail: email,
        summary: `กำหนดห้อง "${room.floorPlan.name} · ${room.label ?? "-"}" ให้อุปกรณ์ ${res.count} รายการ (ทั้งแผนก)`,
      });
    }

    revalidatePath("/assets");
    revalidatePath("/network/floorplan");
    revalidatePath("/rooms");
    return { success: true, count: res.count };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เปลี่ยนห้องของอุปกรณ์ตัวเดียว (ใช้ตอนเดินตรวจแล้วเจอว่าย้ายที่) */
export async function setAssetRoom(assetId: number, floorRoomId: number | null): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { assetId: true } });
    if (!asset) return { success: false, error: "ไม่พบอุปกรณ์" };

    let summary = "ล้างห้องที่ติดตั้ง";
    if (floorRoomId != null) {
      const room = await prisma.floorRoom.findUnique({
        where: { id: floorRoomId },
        select: { label: true, floorPlan: { select: { name: true } } },
      });
      if (!room) return { success: false, error: "ไม่พบห้องนี้" };
      summary = `กำหนดห้องเป็น "${room.floorPlan.name} · ${room.label ?? "-"}"`;
    }

    await prisma.asset.update({ where: { id: assetId }, data: { floorRoomId } });
    await logAudit({ entity: "asset", entityId: assetId, entityRef: asset.assetId, action: "update", byEmail: email, summary });

    revalidatePath(`/assets/item/${asset.assetId}`);
    revalidatePath("/rooms");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export type BuildingFloorTree = {
  siteId: number;
  code: string;
  name: string;
  floors: { id: number; floorNo: number; name: string; rooms: { id: number; label: string | null }[] }[];
}[];

/**
 * อาคาร/สถานที่ → ชั้น → ห้อง (เฉพาะที่เก็บอุปกรณ์ได้) ทั้งหมด — ใช้เติม dropdown "อาคาร → ชั้น → ห้อง"
 * แบบ cascading ในฟอร์มเพิ่ม/แก้ไขอุปกรณ์ (asset-form.tsx) คนละมิติกับ Asset.siteId (สาขา) เพราะ
 * อาคาร 111/115/123/PERFECT ไม่ใช่ "สาขา" ให้เลือกอีกต่อไปตั้งแต่ 24 ส.ค. 2569 (ดู sites.ts) —
 * ที่นี่ไม่กรองด้วย SiteKind เลย ใช้ "มีชั้นจริงไหม" แทน เผื่อสาขาไหนเพิ่มห้องเองผ่าน Settings ทีหลัง
 */
export async function listBuildingFloorRoomTree(): Promise<BuildingFloorTree> {
  await requireCap("asset:update");
  const sites = await prisma.site.findMany({
    where: { floorPlans: { some: {} } },
    orderBy: { code: "asc" },
    include: {
      floorPlans: {
        orderBy: { floorNo: "asc" },
        include: {
          rooms: {
            where: { kind: "room", assignable: true },
            orderBy: { sortOrder: "asc" },
            select: { id: true, label: true },
          },
        },
      },
    },
  });
  return sites.map((s) => ({
    siteId: s.id,
    code: s.code,
    name: s.name,
    floors: s.floorPlans.map((f) => ({ id: f.id, floorNo: f.floorNo, name: f.name, rooms: f.rooms })),
  }));
}
