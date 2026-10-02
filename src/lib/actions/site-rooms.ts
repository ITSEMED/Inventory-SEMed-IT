// src/lib/actions/site-rooms.ts
"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireCap } from "./_session";
import { createFloor, createRoom } from "./floorplan";

export type ActionResult = { success: boolean; error?: string; id?: number };

/** รายชั้น + ห้องของสถานที่นี้ พร้อมจำนวนอุปกรณ์ต่อห้อง — ใช้แสดงในหน้า Settings > Sites */
export async function listSiteFloorsWithRooms(siteId: number) {
  await requireAuth();
  return prisma.floorPlan.findMany({
    where: { siteId },
    orderBy: { floorNo: "asc" },
    include: {
      rooms: { orderBy: { sortOrder: "asc" }, include: { _count: { select: { assets: true } } } },
    },
  });
}

/** กริดง่ายๆ 4 คอลัมน์ ในพื้นที่ normalized 0..1 — พอใช้เป็นตำแหน่งเริ่มต้นไม่ให้ทับห้องเดิม
 *  ตอนเพิ่มห้องจากหน้า Settings (ไม่มี UI ให้ลากวาง) ถ้าอยากได้ตำแหน่งจริงต้องไปปรับที่ /network/floorplan */
function nextGridPosition(existingCount: number) {
  const COLS = 4, CELL_W = 1 / COLS, CELL_H = 0.12, PAD = 0.015;
  const col = existingCount % COLS, row = Math.floor(existingCount / COLS);
  return { x: col * CELL_W + PAD, y: 0.05 + row * CELL_H + PAD, w: CELL_W - PAD * 2, h: CELL_H - PAD * 2 };
}

/**
 * เพิ่มห้องจากหน้า Settings — ผู้ใช้ไม่ต้องรู้เรื่อง x/y/w/h เลย:
 * 1) floorId ไม่ระบุ + สถานที่นี้ยังไม่มีชั้นเลย → สร้าง "ชั้น 1" ให้อัตโนมัติ (createFloor เดิม)
 * 2) กันชื่อซ้ำ (case-insensitive) เฉพาะภายในชั้นเดียวกัน — createRoom เดิมไม่กัน
 * 3) คำนวณตำแหน่งกริดถัดไป (ไม่ทับห้องเดิมบนชั้นนั้น)
 * 4) createRoom เดิม (โค้ดเดียวกับตัวแก้ผังกราฟิก) — ห้องที่ได้จะโผล่ใน /network/floorplan ด้วย
 *    เป็นกล่อง placeholder ลากปรับตำแหน่งทีหลังได้
 */
export async function createRoomForSite(input: {
  siteId: number;
  floorId?: number | null;
  label: string;
  kind?: string | null;
  accent?: string | null;
  assignable?: boolean;
}): Promise<ActionResult> {
  try {
    await requireCap("network:create");
    const label = input.label.trim();
    if (!label) return { success: false, error: "กรุณากรอกชื่อห้อง" };

    let floorPlanId = input.floorId ?? null;
    if (!floorPlanId) {
      const anyFloor = await prisma.floorPlan.findFirst({ where: { siteId: input.siteId }, select: { id: true } });
      if (anyFloor) {
        floorPlanId = anyFloor.id;
      } else {
        const created = await createFloor(input.siteId, "ชั้น 1");
        if (!created.success || !created.id) return { success: false, error: created.error ?? "สร้างชั้นไม่สำเร็จ" };
        floorPlanId = created.id;
      }
    }

    const existing = await prisma.floorRoom.findMany({ where: { floorPlanId }, select: { label: true } });
    const dup = existing.find((r) => r.label && r.label.toLowerCase() === label.toLowerCase());
    if (dup) return { success: false, error: `มีห้องชื่อ "${dup.label}" อยู่แล้วในชั้นนี้` };

    const pos = nextGridPosition(existing.length);
    const res = await createRoom(floorPlanId, { ...pos, label, kind: input.kind ?? "room", accent: input.accent ?? null, assignable: input.assignable ?? true });
    revalidatePath("/settings/sites");
    return res;
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
