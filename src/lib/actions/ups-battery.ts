"use server";

import { findOrCreateVendorId } from "@/lib/vendor-resolve";
import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { parseDateInput, thTodayDate } from "@/lib/utils";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { getPolicy } from "@/lib/policy/policy-server";
import { addMonthsISO } from "@/lib/policy/policy.pure";

type ActionResult = { success: boolean; error?: string };
type Tx = Prisma.TransactionClient;


/**
 * คำนวณสรุปแบต (AssetUpsDetail) ใหม่จากข้อมูลจริงที่เหลืออยู่เสมอ — ไม่ใช้ increment/decrement
 * เพราะเคยพลาดมาแล้ว: เพิ่ม/ลบ/แก้ไขแต่ละทางใช้วิธีคำนวณต่างกัน (increment ตอนเพิ่ม, recompute ตอนลบ)
 * ทำให้ตัวเลขเพี้ยนได้ถ้าแก้ไขซ้อนกัน — ฟังก์ชันนี้เป็นทางเดียวที่ใช้เขียนสรุป ณ ตอนนี้
 */
async function recomputeUpsSummary(tx: Tx, assetId: number): Promise<void> {
  const replacements = await tx.upsBatteryReplacement.findMany({
    where: { assetId },
    orderBy: { replacedDate: "desc" },
    include: { batteries: { orderBy: { slot: "asc" }, take: 1 } },
  });
  const latest = replacements[0];
  const data = {
    batteryReplacementCount: replacements.length,
    lastBatteryChangeDate: latest?.replacedDate ?? null,
    nextBatteryChangeDate: latest?.nextDueDate ?? null,
    batterySerialNo: latest?.batteries[0]?.serialNo ?? latest?.batterySerialNo ?? null,
  };
  // upsert ไม่ใช่ update เฉยๆ — UPS ที่มีอยู่ก่อน chunk ที่เพิ่ม auto-create แถวนี้ให้ (b54150b)
  // ยังไม่มีแถว AssetUpsDetail เลย บันทึกเปลี่ยนแบตครั้งแรกของเครื่องนั้นจะพัง P2025 ถ้าใช้ update
  await tx.assetUpsDetail.upsert({
    where: { assetId },
    update: data,
    create: { assetId, ...data },
  });
}

/** ราคารวมของ 1 ครั้งที่เปลี่ยน = ผลรวมราคาต่อก้อนที่เหลืออยู่จริง (ไม่ใช่ค่าที่ตั้งไว้ตอนสร้างเฉยๆ) */
async function recomputeReplacementPrice(tx: Tx, replacementId: number): Promise<void> {
  const batteries = await tx.upsBattery.findMany({ where: { replacementId }, select: { price: true } });
  const total = batteries.reduce((s, b) => s + (b.price != null ? Number(b.price) : 0), 0);
  await tx.upsBatteryReplacement.update({ where: { id: replacementId }, data: { price: total > 0 ? total : null } });
}

/** บันทึกการเปลี่ยนแบตเตอรี่ UPS + อัปเดตสรุปล่าสุดใน AssetUpsDetail (ทำใน transaction เดียวกัน) */
export async function addBatteryReplacement(input: {
  assetId: number; // Asset.id (numeric PK)
  replacedDate: string;
  batteryBrand?: string | null;
  batterySerialNo?: string | null;
  price?: number | null;
  vendorName?: string | null;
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
    const { email } = await requireCap("asset:create");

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
      // รอบเปลี่ยนแบตตั้งได้ที่ /settings/policies (ค่าเริ่มต้น 24 เดือน = +2 ปีแบบเดิม) · replacedDate เป็นเที่ยงคืน UTC ของวันที่เลือก
      const { upsBatteryMonths } = await getPolicy();
      nextDueDate = parseDateInput(addMonthsISO(replacedDate.toISOString().slice(0, 10), upsBatteryMonths)) ?? replacedDate;
    }

    const validBatteries = (input.batteries ?? []).filter(
      (b) => b.serialNo?.trim() || b.warrantyNo?.trim() || b.warrantyEnd || b.price != null
    );

    // ราคารวม = ผลรวมราคาต่อก้อน (ถ้ามี) ไม่งั้นใช้ราคารวมที่ส่งมา (backward compat)
    const batteryTotal = validBatteries.reduce((sum, b) => sum + (b.price ?? 0), 0);
    const totalPrice = batteryTotal > 0 ? batteryTotal : (input.price ?? null);

    await prisma.$transaction(async (tx) => {
      const vendorId = await findOrCreateVendorId(tx, input.vendorName);
      const rep = await tx.upsBatteryReplacement.create({
        data: {
          assetId: input.assetId,
          replacedDate,
          batteryBrand: input.batteryBrand ?? null,
          batterySerialNo: input.batterySerialNo ?? null,
          price: totalPrice,
          vendorId,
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
            // ต้องระบุเอง ไม่งั้น @default(now()) ทำให้แบตทุกก้อนขึ้นว่าติดตั้ง "วันนี้"
            // ทั้งที่บันทึกย้อนหลัง — วันติดตั้งของแบตต้องเป็นวันเดียวกับที่เปลี่ยนจริง
            installedDate: replacedDate,
            slot: b.slot ?? i + 1,
            serialNo: b.serialNo?.trim() || null,
            warrantyNo: b.warrantyNo?.trim() || null,
            brand: b.brand?.trim() || null,
            warrantyEnd: parseDateInput(b.warrantyEnd),
            price: b.price ?? null,
          })),
        });
      }

      await recomputeUpsSummary(tx, input.assetId);
    });

    await logAudit({
      entity: "asset",
      entityId: input.assetId,
      action: "update",
      byEmail: email,
      summary: `บันทึกเปลี่ยนแบต UPS วันที่ ${input.replacedDate}`,
    });

    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(LOOKUP_TAGS.upsBatteryBrands);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบประวัติการเปลี่ยนแบตทั้งครั้ง (ทุกก้อนในครั้งนั้น) — เช่น บันทึกผิด/ซ้ำทั้งชุด */
export async function deleteBatteryReplacement(id: number, assetId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");

    await prisma.$transaction(async (tx) => {
      await tx.upsBatteryReplacement.delete({ where: { id } });
      await recomputeUpsSummary(tx, assetId);
    });

    await logAudit({
      entity: "asset",
      entityId: assetId,
      action: "delete",
      byEmail: email,
      summary: `ลบประวัติเปลี่ยนแบต UPS #${id}`,
    });

    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(LOOKUP_TAGS.upsBatteryBrands);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ไขข้อมูลของ "ครั้งที่เปลี่ยน" (วันที่/ยี่ห้อ/ร้าน/ผู้ทำ/หมายเหตุ) — ไม่แตะรายก้อนภายใน */
export async function updateBatteryReplacement(input: {
  id: number;
  assetId: number;
  replacedDate: string;
  batteryBrand?: string | null;
  vendorName?: string | null;
  performedBy?: number | null;
  /** ผูก/แก้ใบซ่อมที่เกี่ยวข้องย้อนหลัง — undefined = ไม่แตะค่าเดิม, null = ลบการผูก
   *  ใช้กันค่าซ่อมนับซ้ำตอนบันทึกค่าเปลี่ยนแบตแยกจากตอนเปิดใบซ่อม (ดู getAssetRepairAggregates) */
  repairTicketId?: number | null;
  nextDueDate?: string | null;
  notes?: string | null;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const replacedDate = parseDateInput(input.replacedDate);
    if (!replacedDate) return { success: false, error: "วันที่เปลี่ยนแบตไม่ถูกต้อง" };
    const nextDueDate = input.nextDueDate ? parseDateInput(input.nextDueDate) : undefined;
    if (input.nextDueDate && !nextDueDate) return { success: false, error: "วันครบกำหนดครั้งถัดไปไม่ถูกต้อง" };

    await prisma.$transaction(async (tx) => {
      const vendorId = await findOrCreateVendorId(tx, input.vendorName);
      await tx.upsBatteryReplacement.update({
        where: { id: input.id },
        data: {
          replacedDate,
          batteryBrand: input.batteryBrand ?? null,
          vendorId,
          performedBy: input.performedBy ?? null,
          repairTicketId: input.repairTicketId,
          nextDueDate: nextDueDate ?? undefined,
          notes: input.notes ?? null,
        },
      });
      await recomputeUpsSummary(tx, input.assetId);
    });

    await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `แก้ไขรายการเปลี่ยนแบต UPS #${input.id}` });
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(LOOKUP_TAGS.upsBatteryBrands);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/**
 * แก้ไขแบตรายก้อนเดียว (S/N, เลขประกัน, ยี่ห้อ, วันหมดประกัน, ราคา) — ไม่ต้องลบทิ้งทั้งชุดแล้วเพิ่มใหม่
 * เคสจริง: กรอกเลขซีเรียลผิด หรือแบต 1 ใน 6 ก้อนต้องแก้ราคา
 */
export async function updateBattery(input: {
  id: number;
  assetId: number;
  serialNo?: string | null;
  warrantyNo?: string | null;
  brand?: string | null;
  warrantyEnd?: string | null;
  price?: number | null;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const battery = await prisma.upsBattery.findUnique({ where: { id: input.id }, select: { replacementId: true } });
    if (!battery) return { success: false, error: "ไม่พบแบตเตอรี่รายการนี้" };

    await prisma.$transaction(async (tx) => {
      await tx.upsBattery.update({
        where: { id: input.id },
        data: {
          serialNo: input.serialNo?.trim() || null,
          warrantyNo: input.warrantyNo?.trim() || null,
          brand: input.brand?.trim() || null,
          warrantyEnd: parseDateInput(input.warrantyEnd),
          price: input.price ?? null,
        },
      });
      await recomputeReplacementPrice(tx, battery.replacementId);
      await recomputeUpsSummary(tx, input.assetId);
    });

    await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `แก้ไขแบตเตอรี่ UPS #${input.id}` });
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(LOOKUP_TAGS.upsBatteryBrands);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบแบตรายก้อนเดียวออกจากครั้งที่เปลี่ยน (ก้อนอื่นในครั้งเดียวกันไม่หายตามไปด้วย) */
export async function deleteBattery(id: number, assetId: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const battery = await prisma.upsBattery.findUnique({ where: { id }, select: { replacementId: true } });
    if (!battery) return { success: false, error: "ไม่พบแบตเตอรี่รายการนี้" };

    await prisma.$transaction(async (tx) => {
      await tx.upsBattery.delete({ where: { id } });
      await recomputeReplacementPrice(tx, battery.replacementId);
      await recomputeUpsSummary(tx, assetId);
    });

    await logAudit({ entity: "asset", entityId: assetId, action: "delete", byEmail: email, summary: `ลบแบตเตอรี่ UPS #${id}` });
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(LOOKUP_TAGS.upsBatteryBrands);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ชนิด/รุ่นของ UPS (AssetUpsDetail.upsType) — ฟิลด์เดียวใน AssetUpsDetail ที่ไม่ได้คำนวณจาก
 *  ประวัติเปลี่ยนแบต (ดู recomputeUpsSummary ด้านบน) จึงต้อง upsert ตรง ๆ แยกจากฟังก์ชันอื่นในไฟล์นี้ */
export async function updateUpsType(input: { assetId: number; upsType: string | null }): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const upsType = input.upsType?.trim() || null;
    await prisma.assetUpsDetail.upsert({
      where: { assetId: input.assetId },
      update: { upsType },
      create: { assetId: input.assetId, upsType },
    });
    await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: "แก้ไขชนิด UPS" });
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** เพิ่มแบตอีกก้อนเข้า "ครั้งที่เปลี่ยน" ที่มีอยู่แล้ว — ใช้ตอนเปลี่ยนทีละก้อนแล้วนึกออกว่าลืมก้อนไหน */
export async function addBatteryToReplacement(input: {
  replacementId: number;
  assetId: number;
  slot?: number | null;
  serialNo?: string | null;
  warrantyNo?: string | null;
  brand?: string | null;
  warrantyEnd?: string | null;
  price?: number | null;
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:create");
    await prisma.$transaction(async (tx) => {
      // วันติดตั้ง = วันที่ของครั้งที่เปลี่ยน (เหมือนตอนบันทึกครั้งแรก) — เดิมไม่ส่ง ตกไปที่ default now()
      // ของคอลัมน์ @db.Date ได้วันที่บันทึก (และช่วงเช้ามืดได้วันของเมื่อวาน) แทนวันที่เปลี่ยนจริง
      const replacement = await tx.upsBatteryReplacement.findUnique({ where: { id: input.replacementId }, select: { replacedDate: true } });
      await tx.upsBattery.create({
        data: {
          replacementId: input.replacementId,
          assetId: input.assetId,
          installedDate: replacement?.replacedDate ?? thTodayDate(),
          slot: input.slot ?? null,
          serialNo: input.serialNo?.trim() || null,
          warrantyNo: input.warrantyNo?.trim() || null,
          brand: input.brand?.trim() || null,
          warrantyEnd: parseDateInput(input.warrantyEnd),
          price: input.price ?? null,
        },
      });
      await recomputeReplacementPrice(tx, input.replacementId);
      await recomputeUpsSummary(tx, input.assetId);
    });
    await logAudit({ entity: "asset", entityId: input.assetId, action: "update", byEmail: email, summary: `เพิ่มแบตเตอรี่เข้ารายการ #${input.replacementId}` });
    revalidatePath("/assets/item/[assetId]", "page");
    updateTag(LOOKUP_TAGS.upsBatteryBrands);
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
