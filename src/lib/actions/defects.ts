"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";

type ActionResult = { ok: boolean; error?: string };

/**
 * ยกเลิกรายการชำรุด/สูญหาย → คืน asset เป็น spare
 *
 * เดิมฟังก์ชันนี้ `assetMovement.delete` ลบแถวจริง ประวัติเครื่องจึงหายไปโดยไม่มีร่องรอย
 * ตอนนี้ใช้กลไก void เดียวกับ correctMovement() — แถวยังอยู่ แค่ไม่ถูกนับ (ดู DESIGN.md)
 */
export async function deleteDefectEntry(movementId: number, reason?: string): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const mv = await prisma.assetMovement.findUnique({
      where: { id: movementId },
      // ดึงรหัสอุปกรณ์ที่คนอ่านออกมาด้วย ไว้ใส่ entityRef ของ audit log (assetId ในตารางนี้เป็น FK ตัวเลข)
      select: { id: true, assetId: true, movementType: true, voidedAt: true, asset: { select: { assetId: true } } },
    });
    if (!mv) return { ok: false, error: "ไม่พบรายการ" };
    if (mv.voidedAt) return { ok: false, error: "รายการนี้ถูกยกเลิกไปแล้ว" };
    if (mv.movementType !== "retire" && mv.movementType !== "lost") {
      return { ok: false, error: "รายการนี้ไม่ใช่ชำรุด/สูญหาย" };
    }
    await prisma.$transaction([
      prisma.assetMovement.update({
        where: { id: movementId },
        data: { voidedAt: new Date(), voidedByEmail: email, voidReason: reason?.trim() || "ยกเลิกรายการชำรุด/สูญหาย" },
      }),
      prisma.asset.update({ where: { id: mv.assetId }, data: { status: "spare" } }),
    ]);
    await logAudit({
      entity: "asset",
      entityId: mv.assetId,
      entityRef: mv.asset.assetId,
      action: "delete",
      byEmail: email,
      summary: "ยกเลิกรายการชำรุด/สูญหาย → คืนเป็นสำรอง",
    });
    revalidatePath("/defects");
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * แก้ไขรายการ: สาเหตุ/วันที่ และสลับชำรุด↔หาย (อัปเดตสถานะ asset ตาม)
 *
 * เดิมแก้ทับแถวเดิม ซึ่ง audit trail ที่แก้ทับได้เงียบ ๆ ไม่ใช่ audit trail —
 * ตอนนี้ยกเลิกแถวเดิมแล้วลงแถวใหม่ที่ชี้กลับไปหามัน (กลไกเดียวกับ correctMovement)
 */
export async function updateDefectEntry(input: {
  movementId: number;
  notes?: string | null;
  movementDate?: string | null;
  movementType?: "retire" | "lost";
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const mv = await prisma.assetMovement.findUnique({ where: { id: input.movementId } });
    if (!mv) return { ok: false, error: "ไม่พบรายการ" };
    if (mv.voidedAt) return { ok: false, error: "รายการนี้ถูกยกเลิกไปแล้ว" };
    if (mv.movementType !== "retire" && mv.movementType !== "lost") {
      return { ok: false, error: "รายการนี้ไม่ใช่ชำรุด/สูญหาย" };
    }
    const asset = await prisma.asset.findUniqueOrThrow({ where: { id: mv.assetId }, select: { assetId: true } });
    const newType = input.movementType ?? (mv.movementType as "retire" | "lost");
    const newDate = (input.movementDate ? parseDateInput(input.movementDate) : null) ?? mv.movementDate;
    const newNotes = input.notes !== undefined ? (input.notes?.trim() || null) : mv.notes;

    await prisma.$transaction(async (tx) => {
      await tx.assetMovement.update({
        where: { id: mv.id },
        data: { voidedAt: new Date(), voidedByEmail: email, voidReason: "แก้ไขรายการชำรุด/สูญหาย" },
      });
      await tx.assetMovement.create({
        data: {
          assetId: mv.assetId, movementType: newType, movementDate: newDate, notes: newNotes,
          fromEmployeeId: mv.fromEmployeeId, fromDepartmentId: mv.fromDepartmentId, fromLocation: mv.fromLocation,
          toDepartmentId: mv.toDepartmentId, toLocation: mv.toLocation, documentNo: mv.documentNo,
          performedByEmail: email, correctsMovementId: mv.id,
        },
      });
      if (newType !== mv.movementType) {
        await tx.asset.update({ where: { id: mv.assetId }, data: { status: newType === "lost" ? "lost" : "retired" } });
      }
    });
    await logAudit({
      entity: "asset",
      entityId: mv.assetId,
      entityRef: asset.assetId,
      action: "update",
      byEmail: email,
      summary: "แก้ไขรายการชำรุด/สูญหาย (ยกเลิกของเดิมแล้วลงใหม่)",
    });
    revalidatePath("/defects");
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
