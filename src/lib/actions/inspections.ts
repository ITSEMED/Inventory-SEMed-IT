"use server";

import { thTodayDate } from "@/lib/utils";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

type ActionResult = { ok: boolean; error?: string };

const assetRef = async (id: number) => (await prisma.asset.findUnique({ where: { id }, select: { assetId: true } }))?.assetId ?? null;

/** บันทึกการตรวจเช็คประจำปี (ปีงบประมาณ พ.ศ.) — upsert ต่อ (asset, ปี) */
export async function markInspection(input: {
  assetId: number;
  fiscalYear: number; // e.g. 2568
  result?: string | null; // ผ่าน | ชำรุด | ...
  notes?: string | null;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    await prisma.assetInspection.upsert({
      where: { assetId_fiscalYear: { assetId: input.assetId, fiscalYear: input.fiscalYear } },
      create: {
        assetId: input.assetId,
        fiscalYear: input.fiscalYear,
        inspectionDate: thTodayDate(),
        result: input.result ?? "ผ่าน",
        notes: input.notes ?? null,
      },
      update: {
        inspectionDate: thTodayDate(),
        result: input.result ?? "ผ่าน",
        notes: input.notes ?? null,
      },
    });
    // entityRef = รหัสอุปกรณ์ — หน้ารายละเอียดอุปกรณ์ดึง "ประวัติการแก้ไขข้อมูล" ด้วยค่านี้ ไม่ใส่ = แถวไม่ขึ้นในหน้าเครื่อง
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: await assetRef(input.assetId), action: "update", byEmail: email, summary: `ตรวจเช็คประจำปี ${input.fiscalYear}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeInspection(input: { assetId: number; fiscalYear: number }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    await prisma.assetInspection.delete({
      where: { assetId_fiscalYear: { assetId: input.assetId, fiscalYear: input.fiscalYear } },
    });
    await logAudit({ entity: "asset", entityId: input.assetId, entityRef: await assetRef(input.assetId), action: "update", byEmail: email, summary: `ยกเลิกผลตรวจเช็คประจำปี ${input.fiscalYear}` });
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
