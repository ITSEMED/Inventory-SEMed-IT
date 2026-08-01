"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";

type ActionResult = { ok: boolean; error?: string };

/** ลบรายการชำรุด/สูญหาย: ลบ movement + คืน asset เป็น spare */
export async function deleteDefectEntry(movementId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");
    const mv = await prisma.assetMovement.findUnique({
      where: { id: movementId },
      // ดึงรหัสอุปกรณ์ที่คนอ่านออกมาด้วย ไว้ใส่ entityRef ของ audit log (assetId ในตารางนี้เป็น FK ตัวเลข)
      select: { id: true, assetId: true, movementType: true, asset: { select: { assetId: true } } },
    });
    if (!mv) return { ok: false, error: "ไม่พบรายการ" };
    if (mv.movementType !== "retire" && mv.movementType !== "lost") {
      return { ok: false, error: "รายการนี้ไม่ใช่ชำรุด/สูญหาย" };
    }
    await prisma.$transaction([
      prisma.assetMovement.delete({ where: { id: movementId } }),
      prisma.asset.update({ where: { id: mv.assetId }, data: { status: "spare" } }),
    ]);
    await logAudit({
      entity: "asset",
      entityId: mv.assetId,
      entityRef: mv.asset.assetId,
      action: "delete",
      byEmail: email,
      summary: "ลบรายการชำรุด/สูญหาย → คืนเป็นสำรอง",
    });
    revalidatePath("/defects");
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แก้ไขรายการ: สาเหตุ/วันที่ และสลับชำรุด↔หาย (อัปเดตสถานะ asset ตาม) */
export async function updateDefectEntry(input: {
  movementId: number;
  notes?: string | null;
  movementDate?: string | null;
  movementType?: "retire" | "lost";
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");
    const mv = await prisma.assetMovement.findUnique({
      where: { id: input.movementId },
      // ดึงรหัสอุปกรณ์ที่คนอ่านออกมาด้วย ไว้ใส่ entityRef ของ audit log (assetId ในตารางนี้เป็น FK ตัวเลข)
      select: { id: true, assetId: true, movementType: true, asset: { select: { assetId: true } } },
    });
    if (!mv) return { ok: false, error: "ไม่พบรายการ" };
    if (mv.movementType !== "retire" && mv.movementType !== "lost") {
      return { ok: false, error: "รายการนี้ไม่ใช่ชำรุด/สูญหาย" };
    }
    const newType = input.movementType ?? (mv.movementType as "retire" | "lost");
    const movData: { notes?: string | null; movementDate?: Date; movementType?: "retire" | "lost" } = {};
    if (input.notes !== undefined) movData.notes = input.notes?.trim() || null;
    if (input.movementDate) {
      const d = parseDateInput(input.movementDate);
      if (d) movData.movementDate = d;
    }
    if (input.movementType) movData.movementType = input.movementType;

    const ops: Prisma.PrismaPromise<unknown>[] = [
      prisma.assetMovement.update({ where: { id: input.movementId }, data: movData }),
    ];
    if (input.movementType && input.movementType !== mv.movementType) {
      ops.push(
        prisma.asset.update({
          where: { id: mv.assetId },
          data: { status: newType === "lost" ? "lost" : "retired" },
        })
      );
    }
    await prisma.$transaction(ops);
    await logAudit({
      entity: "asset",
      entityId: mv.assetId,
      entityRef: mv.asset.assetId,
      action: "update",
      byEmail: email,
      summary: "แก้ไขรายการชำรุด/สูญหาย",
    });
    revalidatePath("/defects");
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
