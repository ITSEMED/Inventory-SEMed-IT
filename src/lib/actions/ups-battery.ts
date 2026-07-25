"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";

type ActionResult = { success: boolean; error?: string };

/** บันทึกการเปลี่ยนแบตเตอรี่ UPS + อัปเดตสรุปล่าสุดใน AssetUpsDetail (ทำใน transaction เดียวกัน) */
export async function addBatteryReplacement(input: {
  assetId: number; // Asset.id (numeric PK)
  replacedDate: string;
  batteryBrand?: string | null;
  batterySerialNo?: string | null;
  price?: number | null;
  vendorId?: number | null;
  performedBy?: number | null;
  repairTicketId?: number | null;
  nextDueDate?: string | null;
  notes?: string | null;
  batteries?: {
    serialNo?: string | null;
    warrantyNo?: string | null;
    brand?: string | null;
    warrantyEnd?: string | null;
    price?: number | null;
    slot?: number | null;
  }[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");

    const replacedDate = parseDateInput(input.replacedDate);
    if (!replacedDate) {
      return { success: false, error: "วันที่เปลี่ยนแบตไม่ถูกต้อง" };
    }

    // Default next due date = replacedDate + 2 years, if not explicitly provided
    let nextDueDate: Date;
    if (input.nextDueDate) {
      const parsedNextDueDate = parseDateInput(input.nextDueDate);
      if (!parsedNextDueDate) {
        return { success: false, error: "วันครบกำหนดครั้งถัดไปไม่ถูกต้อง" };
      }
      nextDueDate = parsedNextDueDate;
    } else {
      nextDueDate = new Date(replacedDate);
      nextDueDate.setFullYear(nextDueDate.getFullYear() + 2);
    }

    const existing = await prisma.assetUpsDetail.findUnique({ where: { assetId: input.assetId } });

    const validBatteries = (input.batteries ?? []).filter(
      (b) => b.serialNo?.trim() || b.warrantyNo?.trim() || b.warrantyEnd || b.price != null
    );
    const summarySerialNo = validBatteries.length
      ? validBatteries[0].serialNo?.trim() || null
      : input.batterySerialNo ?? null;

    // ราคารวม = ผลรวมราคาต่อก้อน (ถ้ามี) ไม่งั้นใช้ราคารวมที่ส่งมา (backward compat)
    const batteryTotal = validBatteries.reduce((sum, b) => sum + (b.price ?? 0), 0);
    const totalPrice = batteryTotal > 0 ? batteryTotal : (input.price ?? null);

    await prisma.$transaction(async (tx) => {
      const rep = await tx.upsBatteryReplacement.create({
        data: {
          assetId: input.assetId,
          replacedDate,
          batteryBrand: input.batteryBrand ?? null,
          batterySerialNo: input.batterySerialNo ?? null,
          price: totalPrice,
          vendorId: input.vendorId ?? null,
          performedBy: input.performedBy ?? null,
          repairTicketId: input.repairTicketId ?? null,
          nextDueDate,
          notes: input.notes ?? null,
        },
      });

      if (validBatteries.length) {
        await tx.upsBattery.createMany({
          data: validBatteries.map((b, i) => ({
            replacementId: rep.id,
            assetId: input.assetId,
            slot: b.slot ?? i + 1,
            serialNo: b.serialNo?.trim() || null,
            warrantyNo: b.warrantyNo?.trim() || null,
            brand: b.brand?.trim() || null,
            warrantyEnd: parseDateInput(b.warrantyEnd),
            price: b.price ?? null,
          })),
        });
      }

      await tx.assetUpsDetail.upsert({
        where: { assetId: input.assetId },
        create: {
          assetId: input.assetId,
          batterySerialNo: summarySerialNo,
          batteryReplacementCount: 1,
          lastBatteryChangeDate: replacedDate,
          nextBatteryChangeDate: nextDueDate,
        },
        update: {
          batterySerialNo: summarySerialNo ?? existing?.batterySerialNo ?? null,
          batteryReplacementCount: { increment: 1 },
          lastBatteryChangeDate: replacedDate,
          nextBatteryChangeDate: nextDueDate,
        },
      });
    });

    await logAudit({
      entity: "asset",
      entityId: input.assetId,
      action: "update",
      byEmail: email,
      summary: `บันทึกเปลี่ยนแบต UPS วันที่ ${input.replacedDate}`,
    });

    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * ลบประวัติการเปลี่ยนแบต 1 รายการ (เช่น บันทึกผิด/ซ้ำ)
 *
 * NOTE: เพื่อความถูกต้องสมบูรณ์ ควร recompute lastBatteryChangeDate /
 * nextBatteryChangeDate / batteryReplacementCount ของ AssetUpsDetail ใหม่จาก
 * ประวัติที่เหลือหลังลบ — ที่นี่เลือกทำแบบนั้น (derive จาก record ที่เหลือ,
 * เรียงตาม replacedDate ล่าสุด) แทนการปล่อยให้ค่าสรุปเพี้ยนไปจากของจริง
 */
export async function deleteBatteryReplacement(id: number, assetId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:write");

    await prisma.upsBatteryReplacement.delete({ where: { id } });

    const remaining = await prisma.upsBatteryReplacement.findMany({
      where: { assetId },
      orderBy: { replacedDate: "desc" },
    });

    const latest = remaining[0];
    await prisma.assetUpsDetail.update({
      where: { assetId },
      data: {
        batteryReplacementCount: remaining.length,
        lastBatteryChangeDate: latest?.replacedDate ?? null,
        nextBatteryChangeDate: latest?.nextDueDate ?? null,
        batterySerialNo: latest?.batterySerialNo ?? null,
      },
    });

    await logAudit({
      entity: "asset",
      entityId: assetId,
      action: "delete",
      byEmail: email,
      summary: `ลบประวัติเปลี่ยนแบต UPS #${id}`,
    });

    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
