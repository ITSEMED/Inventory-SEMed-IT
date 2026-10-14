"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { canSeeDeskPeople } from "@/lib/floorplan/desk-access";
import { roomsForFloor, BUILDING } from "@/app/(main)/network/floorplan/floor-config";
import { CHECK_STATION_TYPES, clampPropScale, isPropRotation, PROP_BY_TYPE } from "@/lib/floorplan/props.pure";
import { BUILTIN_PARTS, CAMPUS_PROP_BY_TYPE, fillDefault, normalizeCampusProp } from "@/lib/floorplan/campus-props.pure";
import { FLOOR_FINISHES, WALL_FINISHES, isFloorFinish, isWallFinish } from "@/lib/floorplan/finishes.pure";
import { OPENING_BY_TYPE, OPENING_MAX_W, OPENING_MIN_W, USAGE_VALUES, type LayoutRows } from "@/lib/floorplan/editor.pure";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { compressImage } from "@/lib/image-upload";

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
    const { email } = await requireCap("network:create");
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };

    const floor = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { id: true, name: true } });
    if (!floor) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true, assetId: true } });
    if (!asset) return { success: false, error: "ไม่พบอุปกรณ์" };

    const row = await prisma.devicePlacement.create({
      data: { floorPlanId, assetId, x: clamp01(x), y: clamp01(y), label: label?.trim() || null },
    });
    await logAudit({ entity: "floorplan", entityId: floorPlanId, entityRef: asset.assetId, action: "update", byEmail: email, summary: `ปักหมุด ${asset.assetId} บน ${floor.name}` });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ย้ายตำแหน่งหมุด */
export async function movePlacement(id: number, x: number, y: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };
    const row = await prisma.devicePlacement.update({ where: { id }, data: { x: clamp01(x), y: clamp01(y) }, select: { floorPlanId: true, asset: { select: { assetId: true } }, floorPlan: { select: { name: true } } } });
    await logAudit({ entity: "floorplan", entityId: row.floorPlanId, entityRef: row.asset.assetId, action: "update", byEmail: email, summary: `ย้ายหมุด ${row.asset.assetId} บน ${row.floorPlan.name}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ชื่อห้องบนแปลน (เก็บเป็น override ตาม index) */
export async function renameRoom(floorPlanId: number, roomIndex: number, label: string): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    const fp = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { labelOverrides: true } });
    if (!fp) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    const ov: Record<string, string> = { ...((fp.labelOverrides as Record<string, string> | null) ?? {}) };
    const key = String(roomIndex);
    if (label.trim()) ov[key] = label.trim();
    else delete ov[key];
    await prisma.floorPlan.update({ where: { id: floorPlanId }, data: { labelOverrides: ov } });
    await logAudit({ entity: "floorplan", entityId: floorPlanId, action: "update", byEmail: email, summary: label.trim() ? `แก้ชื่อห้องลำดับ ${roomIndex + 1} เป็น "${label.trim()}"` : `ล้างชื่อที่แก้ของห้องลำดับ ${roomIndex + 1}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบหมุด (ไม่ลบ asset) */
export async function removePlacement(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    const row = await prisma.devicePlacement.delete({ where: { id }, select: { floorPlanId: true, asset: { select: { assetId: true } }, floorPlan: { select: { name: true } } } });
    await logAudit({ entity: "floorplan", entityId: row.floorPlanId, entityRef: row.asset.assetId, action: "update", byEmail: email, summary: `เอาหมุด ${row.asset.assetId} ออกจาก ${row.floorPlan.name}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ═══════════════════════════════════════════════════════════════════
//  จัดการชั้น (Floor) + ห้อง/ผนัง (FloorRoom) + รูปทรงอาคาร — วาดผังเอง
// ═══════════════════════════════════════════════════════════════════

export type RoomInput = {
  x: number; y: number; w: number; h: number;
  label?: string | null; kind?: string | null; accent?: string | null;
  /** เก็บอุปกรณ์ได้ไหม (default true ตอนสร้าง) — ปิดไว้สำหรับห้องน้ำ/บันไดที่ไม่ควรมีของ */
  assignable?: boolean;
};

/** เพิ่มชั้นใหม่ให้อาคาร (auto floorNo ถัดไป) */
export async function createFloor(siteId: number, name?: string | null): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("network:create");
    const last = await prisma.floorPlan.findFirst({ where: { siteId }, orderBy: { floorNo: "desc" }, select: { floorNo: true } });
    const floorNo = (last?.floorNo ?? 0) + 1;
    const row = await prisma.floorPlan.create({
      data: { siteId, floorNo, name: name?.trim() || `ชั้น ${floorNo}`, imageUrl: "", imageW: 0, imageH: 0 },
    });
    await logAudit({ entity: "floorplan", entityId: row.id, entityRef: `ชั้น ${floorNo}`, action: "create", byEmail: email, summary: `เพิ่มชั้น ${floorNo}` });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เปลี่ยนชื่อชั้น */
export async function updateFloor(id: number, name: string): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("network:update");
    await prisma.floorPlan.update({ where: { id }, data: { name: name.trim() || "ชั้น" } });
    await logAudit({ entity: "floorplan", entityId: id, action: "update", byEmail: email, summary: `เปลี่ยนชื่อชั้นเป็น "${name.trim()}"` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบชั้น (ลบห้อง + หมุด cascade) */
export async function deleteFloor(id: number): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("network:delete");
    const fp = await prisma.floorPlan.findUnique({ where: { id }, select: { name: true } });
    await prisma.floorPlan.delete({ where: { id } });
    await logAudit({ entity: "floorplan", entityId: id, entityRef: fp?.name, action: "delete", byEmail: email, summary: `ลบชั้น ${fp?.name ?? id}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** วาดห้อง/ผนังใหม่ (สี่เหลี่ยม normalized 0..1) */
export async function createRoom(floorPlanId: number, r: RoomInput): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("network:create");
    const last = await prisma.floorRoom.findFirst({ where: { floorPlanId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const row = await prisma.floorRoom.create({
      data: {
        floorPlanId,
        x: clamp01(r.x), y: clamp01(r.y), w: clamp01(r.w), h: clamp01(r.h),
        label: r.label?.trim() || null, kind: r.kind || null, accent: r.accent || null,
        assignable: r.assignable ?? true,
        sortOrder: (last?.sortOrder ?? 0) + 1,
      },
    });
    await logAudit({ entity: "floorplan", entityId: floorPlanId, action: "update", byEmail: email, summary: `วาดห้อง "${r.label ?? "-"}"` });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** นำเข้าผังห้องจากแบบเดิม (floor-config อาคาร 115) → สร้าง FloorRoom ใน DB (เฉพาะเมื่อยังว่าง) */
export async function seedFloorRoomsFromConfig(floorPlanId: number, floorNo: number): Promise<ActionResult & { count?: number }> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("network:update");
    const existing = await prisma.floorRoom.count({ where: { floorPlanId } });
    if (existing > 0) return { success: false, error: "ชั้นนี้มีห้องอยู่แล้ว" };
    const src = roomsForFloor(floorNo);
    if (!src.length) return { success: false, error: "ไม่มีผังต้นแบบของชั้นนี้" };
    await prisma.floorRoom.createMany({
      data: src.map((r, i) => ({
        floorPlanId,
        x: clamp01(r.x / BUILDING.w), y: clamp01(r.y / BUILDING.h),
        w: clamp01(r.w / BUILDING.w), h: clamp01(r.h / BUILDING.h),
        label: r.label || null, kind: r.kind || null, accent: r.accent || null,
        sortOrder: i + 1,
      })),
    });
    await logAudit({ entity: "floorplan", entityId: floorPlanId, action: "create", byEmail: email, summary: `นำเข้าผังจากแบบเดิม (${src.length} ห้อง)` });
    revalidatePath("/network/floorplan");
    return { success: true, count: src.length };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ไขห้อง (ตำแหน่ง/ขนาด/ชื่อ/ชนิด/สี) */
export async function updateRoom(id: number, r: Partial<RoomInput>): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const row = await prisma.floorRoom.update({
      where: { id },
      data: {
        x: r.x !== undefined ? clamp01(r.x) : undefined,
        y: r.y !== undefined ? clamp01(r.y) : undefined,
        w: r.w !== undefined ? clamp01(r.w) : undefined,
        h: r.h !== undefined ? clamp01(r.h) : undefined,
        label: r.label !== undefined ? (r.label?.trim() || null) : undefined,
        kind: r.kind !== undefined ? (r.kind || null) : undefined,
        accent: r.accent !== undefined ? (r.accent || null) : undefined,
        assignable: r.assignable,
      },
    });
    // ลากขยับ/ปรับขนาดในตัวแก้ผังเรียก action นี้ถี่มาก — บันทึก audit เฉพาะเมื่อแก้ชื่อ ชนิด หรือสถานะเลือกเป็นที่ตั้งได้
    if (r.label !== undefined || r.kind !== undefined || r.assignable !== undefined) {
      await logAudit({ entity: "floor_room", entityId: id, entityRef: row.label ?? undefined, action: "update", byEmail: op.email, summary: `แก้ห้อง "${row.label ?? "(ไม่มีชื่อ)"}"${r.assignable !== undefined ? ` · เลือกเป็นที่ตั้งอุปกรณ์${r.assignable ? "ได้" : "ไม่ได้"}` : ""}` });
    }
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบห้อง */
export async function deleteRoom(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("network:delete");
    const row = await prisma.floorRoom.delete({ where: { id } });
    await logAudit({ entity: "floor_room", entityId: id, entityRef: row.label ?? undefined, action: "delete", byEmail: op.email, summary: `ลบห้อง "${row.label ?? "(ไม่มีชื่อ)"}"` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้งเส้นรอบอาคารของชั้น (polygon normalized) — ส่ง null = สี่เหลี่ยมเต็ม */
export async function setFloorOutline(floorPlanId: number, points: [number, number][] | null): Promise<ActionResult> {
  try {
    await requireCap("network:update");
    const clean = points && points.length >= 3
      ? points.map(([x, y]) => [clamp01(x), clamp01(y)] as [number, number])
      : null;
    await prisma.floorPlan.update({
      where: { id: floorPlanId },
      data: { outline: clean === null ? Prisma.DbNull : (clean as unknown as Prisma.InputJsonValue) },
    });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้งค่ารูปทรง/ตำแหน่งอาคาร (โมเดลตึก, กว้าง×ลึก, จำนวนชั้น, ตำแหน่งบนแผนผังรวม) */
export async function updateBuildingShape(
  siteId: number,
  data: { shape?: string; buildingW?: number; buildingH?: number; campusX?: number; campusZ?: number; defaultFloors?: number },
): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("network:update");
    await prisma.site.update({
      where: { id: siteId },
      data: {
        shape: data.shape,
        buildingW: data.buildingW, buildingH: data.buildingH,
        campusX: data.campusX, campusZ: data.campusZ,
        defaultFloors: data.defaultFloors,
      },
    });
    await logAudit({ entity: "site", entityId: siteId, action: "update", byEmail: email, summary: "ปรับรูปทรง/ตำแหน่งอาคาร (แผนผัง 3D)" });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เพิ่มอาคารใหม่ (สร้าง Site + โมเดลตึก + วางตำแหน่งบน campus ไม่ให้ทับของเดิม) */
export async function createBuilding(input: {
  code: string; name: string; shape?: string; defaultFloors?: number; buildingW?: number; buildingH?: number;
}): Promise<ActionResult> {
  try {
    // requireCap คืน Operator (มี email อยู่แล้ว) — เดิมเรียก getOperator() ซ้ำทันทีหลังจากนั้น
    const { email } = await requireCap("network:create");
    const code = input.code.trim();
    const name = input.name.trim();
    if (!code || !name) return { success: false, error: "กรุณากรอกรหัสและชื่ออาคาร" };
    const dup = await prisma.site.findUnique({ where: { code }, select: { id: true } });
    if (dup) return { success: false, error: `มีรหัสอาคาร "${code}" อยู่แล้ว` };
    // เช็คชื่อซ้ำด้วย (ไม่ใช่แค่รหัส) — นี่คือทางสร้าง Site อีกจุดหนึ่งนอกจาก createSite() ใน sites.ts
    // ต้องกันซ้ำเหมือนกัน ไม่งั้นสร้างสาขาเดิมซ้ำผ่านทางนี้ได้ (เคยเกิดจริงมาแล้วครั้งหนึ่ง)
    const dupName = await prisma.site.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    if (dupName) return { success: false, error: `มีสาขาชื่อ "${dupName.name}" (รหัส ${dupName.code}) อยู่แล้ว — ใช้สาขาเดิมแทนการสร้างใหม่` };
    // วางอาคารใหม่ไล่ตามจำนวนอาคารที่มี (เว้นระยะ ~34 หน่วยตามแกน X)
    const existing = await prisma.site.count();
    const row = await prisma.site.create({
      data: {
        code, name,
        shape: input.shape ?? "block",
        defaultFloors: input.defaultFloors ?? 4,
        buildingW: input.buildingW ?? 26,
        buildingH: input.buildingH ?? 15,
        campusX: -24 + (existing % 5) * 34,
        campusZ: 24 * Math.floor(existing / 5),
      },
    });
    await logAudit({ entity: "site", entityId: row.id, entityRef: code, action: "create", byEmail: email, summary: `เพิ่มอาคาร ${code} · ${name}` });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ═══════════════════════════════════════════════════════════════════
//  โต๊ะทำงานบนผังชั้น (FloorDesk) — ผูกพนักงานได้โต๊ะละ 1 คน พนักงาน 1 คนมีได้ 1 โต๊ะ
// ═══════════════════════════════════════════════════════════════════

const DESK_ROTATIONS = [0, 90, 180, 270];
const deskName = (d: { id: number; code: string | null }) => d.code?.trim() || `D-${String(d.id).padStart(3, "0")}`;

/** วางโต๊ะใหม่บนแผ่นชั้น (ยังไม่ผูกพนักงาน) */
export async function createDesk(floorPlanId: number, x: number, y: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:create");
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };
    const floor = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { name: true } });
    if (!floor) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    const row = await prisma.floorDesk.create({ data: { floorPlanId, x: clamp01(x), y: clamp01(y) } });
    await logAudit({ entity: "floor_desk", entityId: row.id, entityRef: deskName(row), action: "create", byEmail: email, summary: `วางโต๊ะ ${deskName(row)} บน ${floor.name}` });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ย้าย หมุน หรือตั้งเลขโต๊ะ */
export async function updateDesk(id: number, d: { x?: number; y?: number; rotation?: number; code?: string | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    const data: { x?: number; y?: number; rotation?: number; code?: string | null } = {};
    if (d.x !== undefined || d.y !== undefined) {
      if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };
      data.x = clamp01(d.x!); data.y = clamp01(d.y!);
    }
    if (d.rotation !== undefined) {
      if (!DESK_ROTATIONS.includes(d.rotation)) return { success: false, error: "มุมของโต๊ะไม่ถูกต้อง" };
      data.rotation = d.rotation;
    }
    if (d.code !== undefined) {
      const code = d.code?.trim() || null;
      if (code && code.length > 30) return { success: false, error: "เลขโต๊ะยาวเกิน 30 ตัวอักษร" };
      data.code = code;
    }
    const row = await prisma.floorDesk.update({ where: { id }, data });
    const what = [data.x !== undefined ? "ย้าย" : "", data.rotation !== undefined ? "หมุน" : "", d.code !== undefined ? "ตั้งเลข" : ""].filter(Boolean).join(" / ");
    await logAudit({ entity: "floor_desk", entityId: id, entityRef: deskName(row), action: "update", byEmail: email, summary: `${what || "แก้"}โต๊ะ ${deskName(row)}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ผูกหรือปลดพนักงานของโต๊ะ — เฉพาะผู้ที่เห็นชื่อพนักงานบนผังได้ (desk-access.ts) · พนักงานที่มีโต๊ะอยู่แล้วถูกย้ายมาโต๊ะนี้ */
export async function assignDesk(id: number, employeeId: number | null): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    if (!(await canSeeDeskPeople(op))) return { success: false, error: "เฉพาะแผนกเทคโนโลยีสารสนเทศเท่านั้นที่ผูกพนักงานกับโต๊ะได้" };
    const desk = await prisma.floorDesk.findUnique({ where: { id }, select: { id: true, code: true } });
    if (!desk) return { success: false, error: "ไม่พบโต๊ะนี้" };
    let who = "";
    if (employeeId !== null) {
      const emp = await prisma.employee.findFirst({ where: { id: employeeId, deletedAt: null }, select: { fullName: true } });
      if (!emp) return { success: false, error: "ไม่พบพนักงาน" };
      who = emp.fullName;
    }
    await prisma.$transaction(async (tx) => {
      if (employeeId !== null) await tx.floorDesk.updateMany({ where: { employeeId, NOT: { id } }, data: { employeeId: null } });
      await tx.floorDesk.update({ where: { id }, data: { employeeId } });
    });
    await logAudit({ entity: "floor_desk", entityId: id, entityRef: deskName(desk), action: "update", byEmail: op.email, summary: employeeId === null ? `ปลดพนักงานออกจากโต๊ะ ${deskName(desk)}` : `ผูก ${who} กับโต๊ะ ${deskName(desk)}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เอาโต๊ะออกจากผัง (ไม่กระทบพนักงานและอุปกรณ์) */
export async function deleteDesk(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:delete");
    const row = await prisma.floorDesk.delete({ where: { id } });
    await logAudit({ entity: "floor_desk", entityId: id, entityRef: deskName(row), action: "delete", byEmail: email, summary: `เอาโต๊ะ ${deskName(row)} ออกจากผัง` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── ของวางบนผังชั้น (FloorProp) — คลังชนิดอยู่ที่ src/lib/floorplan/props.pure.ts ──
const propLabel = (type: string) => PROP_BY_TYPE[type]?.label ?? type;

/** วางของจากคลังลงบนผังชั้น */
export async function createProp(floorPlanId: number, p: { type: string; x: number; y: number; rotation?: number; scale?: number; locked?: boolean }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:create");
    if (!PROP_BY_TYPE[p.type]) return { success: false, error: "ไม่รู้จักของชนิดนี้" };
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };
    const rotation = p.rotation ?? 0, scale = clampPropScale(p.scale ?? 1);
    if (!isPropRotation(rotation) || !Number.isFinite(scale)) return { success: false, error: "มุมหรือขนาดไม่ถูกต้อง" };
    const floor = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { name: true } });
    if (!floor) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    const row = await prisma.floorProp.create({ data: { floorPlanId, type: p.type, x: clamp01(p.x), y: clamp01(p.y), rotation, scale, locked: p.locked === true } });
    await logAudit({ entity: "floor_prop", entityId: row.id, entityRef: propLabel(p.type), action: "create", byEmail: email, summary: `วาง${propLabel(p.type)} บน ${floor.name}` });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ย้าย หมุน หรือปรับขนาดของวาง */
export async function updateProp(id: number, d: { x?: number; y?: number; rotation?: number; scale?: number; locked?: boolean }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    const data: { x?: number; y?: number; rotation?: number; scale?: number; locked?: boolean } = {};
    if (typeof d.locked === "boolean") data.locked = d.locked;
    if (d.x !== undefined || d.y !== undefined) {
      if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) return { success: false, error: "พิกัดไม่ถูกต้อง" };
      data.x = clamp01(d.x!); data.y = clamp01(d.y!);
    }
    if (d.rotation !== undefined) {
      if (!isPropRotation(d.rotation)) return { success: false, error: "มุมไม่ถูกต้อง" };
      data.rotation = d.rotation;
    }
    if (d.scale !== undefined) {
      if (!Number.isFinite(d.scale)) return { success: false, error: "ขนาดไม่ถูกต้อง" };
      data.scale = clampPropScale(d.scale);
    }
    const row = await prisma.floorProp.update({ where: { id }, data });
    const what = [data.x !== undefined ? "ย้าย" : "", data.rotation !== undefined ? "หมุน" : "", data.scale !== undefined ? `ปรับขนาดเป็น ${Math.round(data.scale * 100)}%` : "", data.locked !== undefined ? (data.locked ? "ล็อก" : "ปลดล็อก") : ""].filter(Boolean).join(" / ");
    await logAudit({ entity: "floor_prop", entityId: id, entityRef: propLabel(row.type), action: "update", byEmail: email, summary: `${what || "แก้"} ${propLabel(row.type)}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ผูกหรือเลิกผูกทะเบียนของของวาง — เฉพาะชนิดที่คลังระบุหมวดไว้ และเครื่องหนึ่งผูกได้ชิ้นเดียวทั้งระบบ */
export async function linkPropAsset(id: number, assetId: number | null): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    const prop = await prisma.floorProp.findUnique({ where: { id }, select: { id: true, type: true } });
    if (!prop) return { success: false, error: "ไม่พบของชิ้นนี้" };
    let ref = "";
    if (assetId !== null) {
      const allowed = PROP_BY_TYPE[prop.type]?.asset;
      if (!allowed) return { success: false, error: "ของชนิดนี้ผูกทะเบียนไม่ได้" };
      const asset = await prisma.asset.findUnique({ where: { id: assetId }, select: { assetId: true, category: { select: { code: true } }, floorProp: { select: { id: true, type: true, floorPlan: { select: { name: true } } } } } });
      if (!asset) return { success: false, error: "ไม่พบอุปกรณ์" };
      if (!allowed.includes(asset.category.code)) return { success: false, error: "อุปกรณ์นี้อยู่คนละหมวดกับของชิ้นนี้" };
      if (asset.floorProp && asset.floorProp.id !== id) return { success: false, error: `${asset.assetId} ผูกกับ${propLabel(asset.floorProp.type)} บน ${asset.floorProp.floorPlan.name} อยู่แล้ว — เลิกผูกที่นั่นก่อน` };
      ref = asset.assetId;
    }
    await prisma.floorProp.update({ where: { id }, data: { assetId } });
    await logAudit({ entity: "floor_prop", entityId: id, entityRef: ref || propLabel(prop.type), action: "update", byEmail: email, summary: assetId === null ? `เลิกผูกทะเบียนของ${propLabel(prop.type)}` : `ผูก ${ref} กับ${propLabel(prop.type)}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เอาของวางออกจากผัง (ไม่กระทบอุปกรณ์ที่ผูกไว้) */
export async function deleteProp(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:delete");
    const row = await prisma.floorProp.delete({ where: { id } });
    await logAudit({ entity: "floor_prop", entityId: id, entityRef: propLabel(row.type), action: "delete", byEmail: email, summary: `เอา${propLabel(row.type)}ออกจากผัง` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** บันทึกรายการชิ้นส่วนติดอาคารที่เอาออกจากผัง (ซ่อน) — ทั้งชุด · ชิ้นที่ไม่อยู่ในรายการ = แสดงตามเดิม */
export async function saveHiddenParts(parts: string[]): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    const list = [...new Set(parts.filter((k) => typeof k === "string" && BUILTIN_PARTS[k]))];
    await prisma.appSetting.upsert({ where: { key: "floorplan_hidden_parts" }, create: { key: "floorplan_hidden_parts", value: JSON.stringify(list) }, update: { value: JSON.stringify(list) } });
    await logAudit({ entity: "floorplan", action: "update", byEmail: email, entityRef: "ชิ้นส่วนติดอาคาร", summary: list.length ? `เอาชิ้นส่วนติดอาคารออกจากผัง: ${list.map((k) => BUILTIN_PARTS[k]).join(" · ")}` : "นำชิ้นส่วนติดอาคารกลับมาแสดงครบทุกชิ้น" });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ตั้งวัสดุพื้นและสีผนังของห้อง (null = กลับไปใช้ค่าตามชนิดห้อง) — ค่าที่ไม่ส่งมาไม่ถูกแตะ */
export async function setRoomFinish(id: number, f: { floorFinish?: string | null; wallFinish?: string | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    if ((f.floorFinish && !isFloorFinish(f.floorFinish)) || (f.wallFinish && !isWallFinish(f.wallFinish))) return { success: false, error: "ไม่รู้จักวัสดุนี้" };
    const row = await prisma.floorRoom.update({ where: { id }, data: { ...(f.floorFinish !== undefined ? { floorFinish: f.floorFinish || null } : {}), ...(f.wallFinish !== undefined ? { wallFinish: f.wallFinish || null } : {}) } });
    const what = [f.floorFinish !== undefined ? `พื้น: ${FLOOR_FINISHES.find((x) => x.key === f.floorFinish)?.label ?? "ค่าเดิม"}` : "", f.wallFinish !== undefined ? `ผนัง: ${WALL_FINISHES.find((x) => x.key === f.wallFinish)?.label ?? "ค่าเดิม"}` : ""].filter(Boolean).join(" · ");
    await logAudit({ entity: "floor_room", entityId: id, entityRef: row.label ?? undefined, action: "update", byEmail: email, summary: `ตั้งวัสดุห้อง "${row.label ?? "(ไม่มีชื่อ)"}" — ${what}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ── ของวางระดับแคมปัส (CampusProp): กำแพง รั้ว ลานจอด ต้นไม้ ฯลฯ รอบอาคาร — ชนิดและการปัดค่าอยู่ที่ src/lib/floorplan/campus-props.pure.ts ──
const campusLabel = (type: string) => CAMPUS_PROP_BY_TYPE[type]?.label ?? type;

/** วางของชิ้นใหม่บนพื้นแคมปัส (พิกัดเป็นเมตร จุดกำเนิดคืออาคาร 115) */
export async function createCampusProp(p: { type: string; x: number; z: number; rotation?: number; w?: number; d?: number; h?: number | null; locked?: boolean; fill?: number | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:create");
    const def = CAMPUS_PROP_BY_TYPE[p.type];
    if (!def) return { success: false, error: "ไม่รู้จักของชนิดนี้" };
    const data = normalizeCampusProp({ type: p.type, x: p.x, z: p.z, rotation: p.rotation ?? 0, w: p.w ?? def.w, d: p.d ?? def.d, h: p.h ?? null, fill: p.fill ?? null });
    if (!data) return { success: false, error: "ตำแหน่งหรือขนาดไม่ถูกต้อง" };
    const row = await prisma.campusProp.create({ data: { ...data, locked: p.locked === true } });
    await logAudit({ entity: "campus_prop", entityId: row.id, entityRef: def.label, action: "create", byEmail: email, summary: `วาง${def.label}บนพื้นแคมปัส` });
    revalidatePath("/network/floorplan");
    return { success: true, id: row.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ย้าย หมุน หรือปรับขนาดของวางระดับแคมปัส — ค่าที่ไม่ส่งมาใช้ของเดิม แล้วปัดทั้งชุดตามกติกาของชนิด */
export async function updateCampusProp(id: number, d: { x?: number; z?: number; rotation?: number; w?: number; d?: number; h?: number | null; locked?: boolean; fill?: number | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    const old = await prisma.campusProp.findUnique({ where: { id } });
    if (!old) return { success: false, error: "ไม่พบของชิ้นนี้" };
    const data = normalizeCampusProp({ type: old.type, x: d.x ?? old.x, z: d.z ?? old.z, rotation: d.rotation ?? old.rotation, w: d.w ?? old.w, d: d.d ?? old.d, h: d.h !== undefined ? d.h : old.h, fill: d.fill !== undefined ? d.fill : old.fill });
    if (!data) return { success: false, error: "ตำแหน่งหรือขนาดไม่ถูกต้อง" };
    const locked = d.locked ?? old.locked;
    await prisma.campusProp.update({ where: { id }, data: { x: data.x, z: data.z, rotation: data.rotation, w: data.w, d: data.d, h: data.h ?? null, fill: data.fill ?? null, locked } });
    const what = [data.x !== old.x || data.z !== old.z ? "ย้าย" : "", data.rotation !== old.rotation ? "หมุน" : "", data.w !== old.w || data.d !== old.d ? `ปรับขนาดเป็น ${data.w} × ${data.d} ม.` : "", (data.h ?? null) !== (old.h ?? null) ? (data.h ? `ปรับความสูงเป็น ${data.h} ม.` : "คืนความสูงมาตรฐาน") : "", locked !== old.locked ? (locked ? "ล็อก" : "ปลดล็อก") : "", (data.fill ?? null) !== (old.fill ?? null) ? `${old.type === "forest" ? "ตั้งความหนาแน่นของป่า" : "ตั้งรถในลาน"} ${Math.round((data.fill ?? fillDefault(old.type)) * 100)}%` : ""].filter(Boolean).join(" / ");
    await logAudit({ entity: "campus_prop", entityId: id, entityRef: campusLabel(old.type), action: "update", byEmail: email, summary: `${what || "แก้"} ${campusLabel(old.type)}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เอาของวางระดับแคมปัสออก */
export async function deleteCampusProp(id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:delete");
    const row = await prisma.campusProp.delete({ where: { id } });
    await logAudit({ entity: "campus_prop", entityId: id, entityRef: campusLabel(row.type), action: "delete", byEmail: email, summary: `เอา${campusLabel(row.type)}ออกจากพื้นแคมปัส` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** บันทึกลำดับจุดตรวจสุขภาพที่ลูกค้าในฉากเดินไล่ (ชนิดของวางเรียงตามลำดับ) — เก็บใน AppSetting floorplan_check_sequence */
export async function saveCheckSequence(types: string[]): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    if (!Array.isArray(types) || types.length > 20 || types.some((t) => !CHECK_STATION_TYPES.includes(t))) return { success: false, error: "ลำดับจุดตรวจไม่ถูกต้อง" };
    await prisma.appSetting.upsert({ where: { key: "floorplan_check_sequence" }, create: { key: "floorplan_check_sequence", value: JSON.stringify(types) }, update: { value: JSON.stringify(types) } });
    await logAudit({ entity: "floorplan_setting", entityId: 0, entityRef: "ลำดับจุดตรวจ", action: "update", byEmail: email, summary: `ตั้งลำดับจุดตรวจสุขภาพ: ${types.map((t) => PROP_BY_TYPE[t]?.label ?? t).join(" → ") || "(ว่าง)"}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ═══════════════════════════════════════════════════════════════════
//  ตัววาดผังแบบใหม่ — บันทึกผังทั้งชั้นครั้งเดียว (ห้อง ช่องเปิด ผนังกั้น ขอบอาคาร) + รูปแปลนพื้นหลัง
//  ตรรกะและชนิดข้อมูลอยู่ที่ src/lib/floorplan/editor.pure.ts
// ═══════════════════════════════════════════════════════════════════

const ROOM_KINDS = ["room", "stair", "lift", "open", "void", "label"];
const ROOM_ACCENTS = ["server", "it", "cctv", "control", "meeting", "net"];
const CUT_CORNERS = ["nw", "ne", "sw", "se"];
const OPENING_SIDES = ["n", "e", "s", "w"];
const fin = (...v: unknown[]) => v.every((n) => typeof n === "number" && Number.isFinite(n));

/**
 * บันทึกผังของชั้นทั้งชุดตามที่ตัววาดส่งมา: ห้องที่ id ติดลบ = สร้างใหม่ · ห้องเดิมที่ไม่อยู่ในชุด = ลบ (ต้องมีสิทธิ์ลบ)
 * ช่องเปิดและผนังกั้นเขียนทับทั้งชั้น · อุปกรณ์ที่ผูกห้องที่ถูกลบจะไม่มีห้องระบุ (FK SetNull)
 */
export async function saveFloorLayout(floorPlanId: number, layout: LayoutRows): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const floor = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { name: true, rooms: { select: { id: true } } } });
    if (!floor) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    if (!layout || !Array.isArray(layout.rooms) || !Array.isArray(layout.partitions) || layout.rooms.length > 300 || layout.partitions.length > 300) return { success: false, error: "ข้อมูลผังไม่ถูกต้อง" };

    const have = new Set(floor.rooms.map((r) => r.id)), seen = new Set<number>();
    for (const r of layout.rooms) {
      if (!fin(r.id, r.x, r.y, r.w, r.h) || r.w <= 0 || r.h <= 0) return { success: false, error: "ตำแหน่งหรือขนาดห้องไม่ถูกต้อง" };
      if (r.id > 0 && !have.has(r.id)) return { success: false, error: "มีห้องที่ไม่ได้อยู่ในชั้นนี้ — โหลดหน้าใหม่แล้วลองอีกครั้ง" };
      if (seen.has(r.id)) return { success: false, error: "ข้อมูลห้องซ้ำกัน" };
      seen.add(r.id);
      if ((r.label ?? "").trim().length > 60) return { success: false, error: `ชื่อห้อง "${(r.label ?? "").trim().slice(0, 20)}…" ยาวเกิน 60 ตัวอักษร` };
      if (r.kind && !ROOM_KINDS.includes(r.kind)) return { success: false, error: "ชนิดห้องไม่ถูกต้อง" };
      if (r.accent && !ROOM_ACCENTS.includes(r.accent)) return { success: false, error: "สีห้องไม่ถูกต้อง" };
      if (r.usage && !USAGE_VALUES.includes(r.usage)) return { success: false, error: "ประเภทการใช้งานไม่ถูกต้อง" };
      if (r.cutCorner && (!CUT_CORNERS.includes(r.cutCorner) || !fin(r.cutW, r.cutH))) return { success: false, error: "ค่าตัดมุมห้องไม่ถูกต้อง" };
      if (!Array.isArray(r.openings) || r.openings.length > 20) return { success: false, error: "ห้องหนึ่งมีประตูและหน้าต่างได้ไม่เกิน 20 จุด" };
      for (const o of r.openings) if (!OPENING_SIDES.includes(o.side) || !OPENING_BY_TYPE[o.type] || !fin(o.pos, o.width)) return { success: false, error: "ข้อมูลประตู/หน้าต่างไม่ถูกต้อง" };
    }
    if (layout.partitions.some((p) => !fin(p.x1, p.y1, p.x2, p.y2))) return { success: false, error: "ข้อมูลผนังกั้นไม่ถูกต้อง" };
    const outline = Array.isArray(layout.outline) && layout.outline.length >= 3 && layout.outline.length <= 60 && layout.outline.every((p) => Array.isArray(p) && fin(p[0], p[1]))
      ? layout.outline.map(([x, y]) => [clamp01(x), clamp01(y)]) : null;
    const removed = [...have].filter((id) => !seen.has(id));
    if (removed.length) await requireCap("network:delete");

    const roomData = (r: LayoutRows["rooms"][number]) => ({
      x: clamp01(r.x), y: clamp01(r.y), w: clamp01(r.w), h: clamp01(r.h),
      label: r.label?.trim() || null, kind: r.kind || null, accent: r.accent || null, assignable: r.assignable !== false, usage: r.usage || null,
      cutCorner: r.cutCorner || null, cutW: r.cutCorner ? Math.max(0.1, Math.min(0.9, r.cutW!)) : null, cutH: r.cutCorner ? Math.max(0.1, Math.min(0.9, r.cutH!)) : null,
    });
    let created = 0, openings = 0;
    await prisma.$transaction(async (tx) => {
      if (removed.length) await tx.floorRoom.deleteMany({ where: { id: { in: removed }, floorPlanId } });
      await tx.floorOpening.deleteMany({ where: { floorPlanId } });
      await tx.floorPartition.deleteMany({ where: { floorPlanId } });
      const rows: { floorPlanId: number; roomId: number; side: string; pos: number; type: string; width: number }[] = [];
      for (const [i, r] of layout.rooms.entries()) {
        const data = { ...roomData(r), sortOrder: i + 1 };
        let id = r.id;
        if (r.id > 0) await tx.floorRoom.update({ where: { id: r.id }, data });
        else { id = (await tx.floorRoom.create({ data: { ...data, floorPlanId }, select: { id: true } })).id; created++; }
        for (const o of r.openings) rows.push({ floorPlanId, roomId: id, side: o.side, pos: clamp01(o.pos), type: o.type, width: Math.max(OPENING_MIN_W, Math.min(OPENING_MAX_W, o.width)) });
      }
      openings = rows.length;
      if (rows.length) await tx.floorOpening.createMany({ data: rows });
      if (layout.partitions.length) await tx.floorPartition.createMany({ data: layout.partitions.map((p) => ({ floorPlanId, x1: clamp01(p.x1), y1: clamp01(p.y1), x2: clamp01(p.x2), y2: clamp01(p.y2) })) });
      await tx.floorPlan.update({ where: { id: floorPlanId }, data: { outline: outline === null ? Prisma.DbNull : (outline as unknown as Prisma.InputJsonValue), bgOpacity: fin(layout.bgOpacity) ? Math.max(0.1, Math.min(1, layout.bgOpacity)) : undefined } });
    }, { timeout: 60_000, maxWait: 15_000 });

    await logAudit({
      entity: "floorplan", entityId: floorPlanId, entityRef: floor.name, action: "update", byEmail: op.email,
      summary: `บันทึกผัง ${floor.name}: ${layout.rooms.length} ห้อง${created ? ` (ใหม่ ${created})` : ""}${removed.length ? ` · ลบ ${removed.length} ห้อง` : ""} · ประตู/หน้าต่าง ${openings} · ผนังกั้น ${layout.partitions.length}${outline ? " · ตั้งขอบอาคาร" : ""}`,
    });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** อัปโหลดรูปแปลนพื้นหลังของชั้น (ชั้นละ 1 รูป — รูปเดิมถูกลบออกจากที่เก็บ) ใช้ลอกลายในตัววาดผังเท่านั้น */
export async function uploadFloorBackground(floorPlanId: number, formData: FormData): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { success: false, error: "ไม่พบไฟล์" };
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return { success: false, error: "รองรับเฉพาะรูปภาพ PNG, JPG หรือ WebP" };
    if (file.size > 8 * 1024 * 1024) return { success: false, error: "ไฟล์ต้องไม่เกิน 8MB" };
    const floor = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { name: true, bgImageUrl: true } });
    if (!floor) return { success: false, error: "ไม่พบแปลนชั้นนี้" };
    const { buffer, contentType } = await compressImage(file);
    const path = `floorplans/${floorPlanId}/bg-${Date.now()}.${contentType === "image/webp" ? "webp" : contentType === "image/png" ? "png" : "jpg"}`;
    const admin = createAdminClient();
    const { error } = await admin.storage.from(MEDIA_BUCKET).upload(path, buffer, { contentType, upsert: false });
    if (error) throw new Error(error.message);
    await prisma.floorPlan.update({ where: { id: floorPlanId }, data: { bgImageUrl: path } });
    if (floor.bgImageUrl) await admin.storage.from(MEDIA_BUCKET).remove([floor.bgImageUrl]).catch(() => {});
    await logAudit({ entity: "floorplan", entityId: floorPlanId, entityRef: floor.name, action: "update", byEmail: op.email, summary: `อัปโหลดรูปแปลนพื้นหลังของ ${floor.name}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เอารูปแปลนพื้นหลังของชั้นออก */
export async function removeFloorBackground(floorPlanId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const floor = await prisma.floorPlan.findUnique({ where: { id: floorPlanId }, select: { name: true, bgImageUrl: true } });
    if (!floor?.bgImageUrl) return { success: false, error: "ชั้นนี้ไม่มีรูปแปลนพื้นหลัง" };
    await prisma.floorPlan.update({ where: { id: floorPlanId }, data: { bgImageUrl: null } });
    await createAdminClient().storage.from(MEDIA_BUCKET).remove([floor.bgImageUrl]).catch(() => {});
    await logAudit({ entity: "floorplan", entityId: floorPlanId, entityRef: floor.name, action: "update", byEmail: op.email, summary: `เอารูปแปลนพื้นหลังของ ${floor.name} ออก` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * บันทึกประตู/หน้าต่างของห้องทีละห้อง (เขียนทับทั้งรายการของห้องนั้น) — ใช้ตอนวาง ย้าย แก้ หรือเอาออกจากฉาก 3 มิติ
 * ส่งได้หลายห้องในครั้งเดียว (ย้ายบานข้ามห้อง = แก้สองห้อง) · รายการว่าง = ห้องกลับไปใช้ประตูกลางผนังอัตโนมัติ
 */
export async function saveRoomOpenings(items: { roomId: number; openings: { side: string; pos: number; type: string; width: number }[] }[], summary: string): Promise<ActionResult> {
  try {
    const { email } = await requireCap("network:update");
    if (!Array.isArray(items) || items.length === 0 || items.length > 4 || new Set(items.map((x) => x.roomId)).size !== items.length) return { success: false, error: "ข้อมูลไม่ถูกต้อง" };
    for (const it of items) {
      if (!Array.isArray(it.openings) || it.openings.length > 20) return { success: false, error: "ห้องหนึ่งมีประตูและหน้าต่างได้ไม่เกิน 20 จุด" };
      for (const o of it.openings) if (!OPENING_SIDES.includes(o.side) || !OPENING_BY_TYPE[o.type] || !fin(o.pos, o.width)) return { success: false, error: "ข้อมูลประตู/หน้าต่างไม่ถูกต้อง" };
    }
    const rooms = await prisma.floorRoom.findMany({ where: { id: { in: items.map((x) => x.roomId) } }, select: { id: true, label: true, floorPlanId: true } });
    if (rooms.length !== items.length) return { success: false, error: "ไม่พบห้องนี้แล้ว — โหลดหน้าใหม่แล้วลองอีกครั้ง" };
    const floorOf = new Map(rooms.map((r) => [r.id, r.floorPlanId]));
    await prisma.$transaction([
      prisma.floorOpening.deleteMany({ where: { roomId: { in: items.map((x) => x.roomId) } } }),
      prisma.floorOpening.createMany({ data: items.flatMap((it) => it.openings.map((o) => ({ floorPlanId: floorOf.get(it.roomId)!, roomId: it.roomId, side: o.side, pos: clamp01(o.pos), type: o.type, width: Math.max(OPENING_MIN_W, Math.min(OPENING_MAX_W, o.width)) }))) }),
    ]);
    await logAudit({ entity: "floor_room", entityId: rooms[0].id, entityRef: rooms[0].label ?? undefined, action: "update", byEmail: email, summary: `${String(summary).slice(0, 120)} · ${rooms.map((r) => `"${r.label ?? "(ไม่มีชื่อ)"}"`).join(" และ ")}` });
    revalidatePath("/network/floorplan");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
