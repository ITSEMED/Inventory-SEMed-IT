"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { buildPlanIndex, isCampusSite, placeAsset } from "@/lib/rooms/room-view.pure";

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
 *
 * ขอบเขตของเครื่อง (2569-10-07): เดิมกรองด้วย Asset.siteId เทียบกับ site ของห้อง ซึ่งใช้ไม่ได้ตั้งแต่เครื่อง
 * ในอาคาร 111/115/123 ย้าย siteId ไปรวมที่สาขา HOSPITAL (อาคารเหลือเฉพาะผังชั้น) — เลือกอาคารได้ 1 เครื่อง
 * เลือก "ทุกอาคาร" กวาดเครื่องของแผนกที่คลินิกสาขามาด้วย ตอนนี้ขอบเขตมาจากห้องปลายทางเอง:
 *   - ห้องของอาคาร → เฉพาะเครื่องในพื้นที่ที่มีอาคาร (อาคาร + สาขาที่อาคารสังกัด) ไม่แตะสาขาอื่น
 *   - onlyFloorClue = true (ค่าเริ่มต้น) → เฉพาะเครื่องที่ช่องสถานที่เดิมชี้มาอาคาร+ชั้นของห้องนี้
 * ตรรกะอ่านช่องสถานที่อยู่ที่ lib/rooms/room-view.pure.ts ตัวเดียวกับที่หน้า /rooms ใช้นับ
 * จำนวนบนปุ่มจึงเท่ากับจำนวนที่ถูกแก้จริง
 */
export async function bulkAssignRoomByDepartment(input: {
  departmentId: number;
  floorRoomId: number;
  onlyEmpty?: boolean;
  onlyFloorClue?: boolean;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("masterdata:manage");
    if (!input.departmentId || Number.isNaN(input.departmentId)) return { success: false, error: "กรุณาเลือกแผนกก่อน" };
    if (!input.floorRoomId || Number.isNaN(input.floorRoomId)) return { success: false, error: "กรุณาเลือกห้องก่อน" };
    const onlyEmpty = input.onlyEmpty ?? true;
    const onlyFloorClue = input.onlyFloorClue ?? true;

    const [room, sites] = await Promise.all([
      prisma.floorRoom.findUnique({
        where: { id: input.floorRoomId },
        select: {
          id: true, label: true, kind: true,
          floorPlan: { select: { id: true, siteId: true, floorNo: true, name: true, site: { select: { code: true, kind: true } } } },
        },
      }),
      prisma.site.findMany({ select: { id: true, code: true, name: true, kind: true } }),
    ]);
    if (!room || room.kind !== "room") return { success: false, error: "ไม่พบห้องนี้" };

    const roomSite = room.floorPlan.site;
    const scopeSiteIds = isCampusSite(roomSite) ? sites.filter(isCampusSite).map((s) => s.id) : [room.floorPlan.siteId];

    const candidates = await prisma.asset.findMany({
      where: {
        departmentId: input.departmentId,
        status: { in: ["active", "spare"] },
        siteId: { in: scopeSiteIds },
        ...(onlyEmpty ? { floorRoomId: null } : {}),
      },
      select: { id: true, siteId: true, location: true },
    });
    const index = buildPlanIndex(sites, [{ id: room.floorPlan.id, siteId: room.floorPlan.siteId, floorNo: room.floorPlan.floorNo, name: room.floorPlan.name }]);
    const ids = (onlyFloorClue
      ? candidates.filter((a) => { const p = placeAsset(a, index); return p.kind === "floor" && p.floorId === room.floorPlan.id; })
      : candidates
    ).map((a) => a.id);

    const res = ids.length
      ? await prisma.asset.updateMany({ where: { id: { in: ids } }, data: { floorRoomId: input.floorRoomId } })
      : { count: 0 };

    if (res.count > 0) {
      await logAudit({
        entity: "asset",
        entityId: input.floorRoomId,
        action: "update",
        byEmail: email,
        summary: `กำหนดห้อง "${room.floorPlan.name} · ${room.label ?? "-"}" ให้อุปกรณ์ ${res.count} รายการ (ทั้งแผนก${onlyFloorClue ? " เฉพาะที่ช่องสถานที่เดิมระบุชั้นนี้" : ""})`,
      });
    }

    revalidatePath("/assets");
    updateTag(PAGE_CACHE_TAGS.assets);
    revalidatePath("/network/floorplan");
    revalidatePath("/rooms");
    return { success: true, count: res.count };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** จำนวนเครื่องสูงสุดต่อการระบุห้องหนึ่งครั้ง — เกินนี้ถือว่าผิดปกติ (เครื่องใช้งาน/สำรองทั้งระบบมีไม่ถึงพัน) */
const MAX_ASSIGN_BATCH = 1000;

/**
 * ระบุห้องให้เครื่องที่เลือกหลายเครื่องในครั้งเดียว — ใช้ที่ /rooms/unassigned (เลือกแถวแล้วเลือกห้อง)
 * และหน้าห้อง /rooms/[roomId] (ย้ายเครื่องที่รออยู่บนชั้นเข้าห้องนี้) · รับรหัสอุปกรณ์ (Asset.assetId)
 */
export async function assignAssetsToRoom(assetIds: string[], floorRoomId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const ids = [...new Set((Array.isArray(assetIds) ? assetIds : []).filter((v): v is string => typeof v === "string" && v.length > 0))];
    if (ids.length === 0) return { success: false, error: "ยังไม่ได้เลือกเครื่อง" };
    if (ids.length > MAX_ASSIGN_BATCH) return { success: false, error: `เลือกได้ครั้งละไม่เกิน ${MAX_ASSIGN_BATCH} เครื่อง` };
    if (!Number.isInteger(floorRoomId) || floorRoomId <= 0) return { success: false, error: "กรุณาเลือกห้องก่อน" };

    const room = await prisma.floorRoom.findUnique({
      where: { id: floorRoomId },
      select: { label: true, kind: true, floorPlan: { select: { name: true, site: { select: { name: true } } } } },
    });
    if (!room || room.kind !== "room") return { success: false, error: "ไม่พบห้องนี้" };

    const res = await prisma.asset.updateMany({ where: { assetId: { in: ids } }, data: { floorRoomId } });
    if (res.count > 0) {
      const shown = ids.slice(0, 20).join(", ");
      await logAudit({
        entity: "asset",
        entityId: floorRoomId,
        action: "update",
        byEmail: email,
        summary: `กำหนดห้อง "${room.floorPlan.site.name} · ${room.floorPlan.name} · ${room.label ?? "-"}" ให้อุปกรณ์ ${res.count} รายการ (${shown}${ids.length > 20 ? ` และอีก ${ids.length - 20} รายการ` : ""})`,
      });
    }

    revalidatePath("/assets");
    updateTag(PAGE_CACHE_TAGS.assets);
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
    updateTag(PAGE_CACHE_TAGS.assets);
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
