"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireStaff } from "./_session";
import { parseDateInput } from "@/lib/utils";
import { SPEC_FIELD_BY_COMPONENT_TYPE } from "@/lib/asset-component-spec";
import type { ComponentType, Prisma } from "@prisma/client";

type ActionResult = { success: boolean; error?: string };

/** ประเภทชิ้นส่วนที่ active อยู่ใน BOM ของเครื่องนี้ แปลงเป็นชื่อฟิลด์สเปคเครื่องที่ตรงกันแล้ว (unique) —
 * ใช้ตัดสินว่าช่องไหนในฟอร์มแก้ไขอุปกรณ์ควรเป็น read-only (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) */
export async function listActiveComponentSpecFields(assetId: number): Promise<string[]> {
  await requireStaff();
  const rows = await prisma.assetComponent.findMany({
    where: { assetId, status: "active" },
    select: { componentType: true },
    distinct: ["componentType"],
  });
  const fields = rows.map((r) => SPEC_FIELD_BY_COMPONENT_TYPE[r.componentType]).filter((f): f is NonNullable<typeof f> => !!f);
  return [...new Set(fields)];
}

/**
 * รวมสเปคของชิ้นส่วน BOM ประเภทเดียวกันที่ active ทั้งหมด แล้วเติมช่องสเปคเครื่องที่ตรงกันให้อัตโนมัติ
 * (เช่น componentType=cpu → AssetComputerSpec.cpu, componentType=storage → .storage) เรียกทุกครั้งที่
 * ชิ้นส่วนของเครื่องถูกเพิ่ม/แก้/ถอด/ลบ — ใช้กับทุกประเภทที่มีฟิลด์ปลายทางจริง (ดู SPEC_FIELD_BY_COMPONENT_TYPE)
 *
 * ตั้งใจไม่แตะอะไรเลยถ้าเครื่องนั้นไม่มีชิ้นส่วนประเภทนี้ใน BOM สักแถว (status=active) เพราะคอมสำเร็จรูป
 * ส่วนใหญ่ไม่ได้แกะเครื่องมาบันทึกทีละแถวใน BOM — ค่าที่พนักงานกรอกเองในฟอร์มแก้ไขอุปกรณ์ต้องอยู่ครบ
 * ฟังก์ชันนี้เข้ามาแทนที่เฉพาะตอนเริ่มมีการติดตามเป็นชิ้นๆ จริง (custom build) เท่านั้น
 *
 * รับ `db` ได้ทั้ง prisma ตรงๆ หรือ tx จาก $transaction (เหมือน insertAssetTx ใน assets.ts)
 * เพราะ addComponentAndLinkTicket ใน component-repair.ts เรียกจากในทรานแซกชัน
 */
export async function syncComponentSpec(
  db: Prisma.TransactionClient | typeof prisma,
  assetId: number,
  componentType: ComponentType,
): Promise<void> {
  const field = SPEC_FIELD_BY_COMPONENT_TYPE[componentType];
  if (!field) return; // monitor หรือประเภทที่ไม่มีฟิลด์ปลายทาง — ไม่ต้องทำอะไร

  const rows = await db.assetComponent.findMany({
    where: { assetId, componentType, status: "active" },
    select: { spec: true },
    orderBy: { installedDate: "asc" },
  });
  const specs = rows.map((r) => (r.spec ?? "").trim()).filter(Boolean);
  if (specs.length === 0) return; // ไม่มีชิ้นส่วนประเภทนี้ใน BOM (หรือมีแต่ไม่มีใครกรอกสเปค) — ไม่แตะค่าเดิม

  let combined: string;
  if (specs.length === 1) {
    combined = specs[0];
  } else {
    // รวมความจุรวมได้ก็ต่อเมื่อทุกแถวขึ้นต้นด้วยตัวเลข+GB ชัดเจน (เช่น RAM/Storage หลายแท่ง/หลายลูก
    // "8GB DDR4 3200MHz", "512GB NVMe") ถ้ามีแถวไหนพิมพ์แบบอื่นหรือเป็นประเภทที่ไม่ใช้หน่วย GB
    // (เช่น cpu/motherboard) ก็แค่ต่อสเปคด้วย " + " ไม่เดาความจุรวมให้ผิดๆ
    const sizes = specs.map((s) => { const m = s.match(/^(\d+(?:\.\d+)?)\s*GB/i); return m ? parseFloat(m[1]) : null; });
    const total = sizes.every((n) => n != null) ? sizes.reduce((a, b) => (a as number) + (b as number), 0) : null;
    combined = (total != null ? `${total}GB รวม — ` : "") + specs.join(" + ");
  }
  // updateMany ไม่ throw ถ้าไม่มีแถว AssetComputerSpec (เช่น ยังไม่เคยกรอกสเปคเครื่องเลย) — ปลอดภัยกว่า update
  await db.assetComputerSpec.updateMany({ where: { assetId }, data: { [field]: combined.slice(0, 100) } });
}

const COMPONENT_TH: Record<string, string> = {
  cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
  psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
};

/** ชิ้นส่วนที่ยังติดอยู่ในเครื่อง (status=active) — ใช้เลือกตอนผูกใบซ่อมย้อนหลังเข้ากับชิ้นส่วนใดชิ้นหนึ่ง */
export async function listActiveComponents(assetId: number): Promise<{ id: number; label: string; serialNo: string | null }[]> {
  await requireStaff();
  const rows = await prisma.assetComponent.findMany({
    where: { assetId, status: "active" },
    select: { id: true, componentType: true, brand: true, model: true, serialNo: true },
    orderBy: { installedDate: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    label: [COMPONENT_TH[r.componentType] ?? r.componentType, r.brand, r.model].filter(Boolean).join(" "),
    serialNo: r.serialNo,
  }));
}

function toDate(v?: string | null): Date | null | undefined {
  if (v === undefined) return undefined;
  if (!v) return null;
  const d = parseDateInput(v);
  return d;
}

type ComponentInput = {
  componentType: string;
  brand?: string | null;
  model?: string | null;
  serialNo?: string | null;
  spec?: string | null;
  purchaseDate?: string | null;
  warrantyEnd?: string | null;
  warrantyAdvice?: string | null;
  price?: number | null;
  vendorId?: number | null;
  installedDate?: string | null;
  notes?: string | null;
};

/** เพิ่มชิ้นส่วนคอมพิวเตอร์ (BOM) — ใช้กับเครื่อง custom build ที่แต่ละชิ้นมีประกัน/serial ต่างกัน */
export async function addComponent(input: ComponentInput & { assetId: number }): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    await prisma.assetComponent.create({
      data: {
        assetId: input.assetId,
        componentType: input.componentType as ComponentType,
        brand: input.brand || null,
        model: input.model || null,
        serialNo: input.serialNo || null,
        spec: input.spec || null,
        purchaseDate: toDate(input.purchaseDate) ?? null,
        warrantyEnd: toDate(input.warrantyEnd) ?? null,
        warrantyAdvice: input.warrantyAdvice || null,
        price: input.price != null ? input.price : null,
        vendorId: input.vendorId ?? null,
        installedDate: toDate(input.installedDate) ?? new Date(),
        notes: input.notes || null,
        status: "active",
      },
    });
    await syncComponentSpec(prisma, input.assetId, input.componentType as ComponentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** แก้ไขข้อมูลชิ้นส่วน (แก้ typo, อัปเดตประกัน ฯลฯ) */
export async function updateComponent(id: number, input: ComponentInput): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const before = await prisma.assetComponent.findUnique({ where: { id }, select: { componentType: true } });
    const row = await prisma.assetComponent.update({
      where: { id },
      data: {
        componentType: input.componentType as ComponentType,
        brand: input.brand || null,
        model: input.model || null,
        serialNo: input.serialNo || null,
        spec: input.spec || null,
        purchaseDate: toDate(input.purchaseDate) ?? null,
        warrantyEnd: toDate(input.warrantyEnd) ?? null,
        warrantyAdvice: input.warrantyAdvice || null,
        price: input.price != null ? input.price : null,
        vendorId: input.vendorId ?? null,
        installedDate: toDate(input.installedDate) ?? undefined,
        notes: input.notes || null,
        // แก้ผ่านฟอร์มนี้ = คนยืนยันข้อมูลเองแล้ว ล็อกไม่ให้ agent sync เขียนทับ brand/model/spec อีก
        // (ดู asset-link.ts) — กันเคสจริง: agent อ่าน RAM brand ได้แค่โค้ดดิบ WMI เช่น "0x0000"
        // คนแก้เป็นชื่อจริงแล้วโดนสแกนรอบถัดไปเขียนทับกลับเป็นโค้ดดิบซ้ำทุกวัน
        autoSyncLocked: true,
      },
    });
    // sync ทั้งประเภทใหม่ (สเปคที่เพิ่งแก้) และประเภทเดิม (เผื่อย้ายออกจากประเภทนั้น ค่าที่รวมไว้ต้องคำนวณใหม่
    // โดยไม่มีแถวนี้แล้ว) — ถ้าไม่เปลี่ยนประเภทเลยก็แค่ sync ซ้ำอันเดียว ไม่มีผลเสีย
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    if (before && before.componentType !== row.componentType) {
      await syncComponentSpec(prisma, row.assetId, before.componentType);
    }
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ถอดชิ้นส่วนออกจากเครื่อง (เก็บประวัติไว้) — เช่น เปลี่ยน SSD ลูกเก่าถูกถอดออก */
export async function markComponentRemoved(id: number, removedDate?: string | null): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const row = await prisma.assetComponent.update({
      where: { id },
      data: { status: "removed", removedDate: toDate(removedDate) ?? new Date() },
    });
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** คืนสถานะชิ้นส่วนเป็น active (แก้ไขกรณีถอดผิด) */
export async function reactivateComponent(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const row = await prisma.assetComponent.update({
      where: { id },
      data: { status: "active", removedDate: null },
    });
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** ลบข้อมูลชิ้นส่วนถาวร — ใช้เฉพาะกรณีบันทึกผิดพลาดเท่านั้น (ไม่ใช่กรณีถอดออกจริง ให้ใช้ markComponentRemoved) */
export async function deleteComponent(id: number): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    const row = await prisma.assetComponent.delete({ where: { id } });
    await syncComponentSpec(prisma, row.assetId, row.componentType);
    revalidatePath("/assets/item/[assetId]", "page");
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
