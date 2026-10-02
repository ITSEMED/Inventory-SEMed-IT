"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput } from "@/lib/utils";
import { LOOKUP_TAGS } from "@/lib/lookups";

type ActionResult = { success: boolean; error?: string };

/** บันทึกการเปลี่ยนหมึกปริ้นเตอร์/เครื่องถ่ายเอกสาร 1 ครั้ง */
export async function addTonerReplacement(input: {
  assetId: number; // Asset.id (numeric PK)
  replacedDate: string;
  cartridgeModel?: string | null;
  color?: string | null;
  quantity?: number | null;
  serialNo?: string | null;
  price?: number | null;
  pageCount?: number | null;
  vendorId?: number | null;
  performedBy?: number | null;
  repairTicketId?: number | null;
  notes?: string | null;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:create");

    const replacedDate = parseDateInput(input.replacedDate);
    if (!replacedDate) return { success: false, error: "วันที่เปลี่ยนหมึกไม่ถูกต้อง" };

    await prisma.printerTonerReplacement.create({
      data: {
        assetId: input.assetId,
        replacedDate,
        cartridgeModel: input.cartridgeModel?.trim() || null,
        color: input.color?.trim() || null,
        quantity: input.quantity && input.quantity > 0 ? Math.floor(input.quantity) : 1,
        serialNo: input.serialNo?.trim() || null,
        price: input.price ?? null,
        pageCount: input.pageCount != null ? Math.floor(input.pageCount) : null,
        vendorId: input.vendorId ?? null,
        performedBy: input.performedBy ?? null,
        repairTicketId: input.repairTicketId ?? null,
        notes: input.notes?.trim() || null,
      },
    });

    await logAudit({
      entity: "asset",
      entityId: input.assetId,
      action: "update",
      byEmail: email,
      summary: `บันทึกเปลี่ยนหมึก${input.cartridgeModel ? ` ${input.cartridgeModel}` : ""} วันที่ ${input.replacedDate}`,
    });

    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(LOOKUP_TAGS.tonerCartridgeModels);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบประวัติการเปลี่ยนหมึก 1 รายการ */
export async function deleteTonerReplacement(id: number, assetId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    await prisma.printerTonerReplacement.delete({ where: { id } });
    await logAudit({
      entity: "asset",
      entityId: assetId,
      action: "delete",
      byEmail: email,
      summary: `ลบประวัติเปลี่ยนหมึก #${id}`,
    });
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
