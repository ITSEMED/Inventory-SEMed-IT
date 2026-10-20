"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

type ActionResult = { success: boolean; error?: string; id?: number };

export type SimInput = {
  phoneNumber: string;
  imei: string | null;
  carrier: string | null;
  simType: string | null;
  packageName: string | null;
  monthlyPrice: number | null;
  billingCycle: string | null;
  expiryDate: string | null; // yyyy-mm-dd
  companyOwned: boolean;
  status: string;
  holderEmployeeId: number | null;
  assetId: number | null;
  notes: string | null;
};

const MOBILE_CATEGORY_CODES = new Set(["07", "09"]); // แท็บเล็ต / มือถือ
const NETWORK_CATEGORY_CODE = "13"; // อุปกรณ์เครือข่าย (ซิมเราท์เตอร์)

function validate(input: SimInput): string | null {
  if (!input.phoneNumber.trim()) return "กรุณากรอกเบอร์ซิม";
  return null;
}

/**
 * ซิมที่ผูกกับ asset ที่มี AssetMobileDetail/AssetNetworkDetail อยู่แล้ว — mirror ฟิลด์ที่ยังใช้อยู่จริง
 * (ฟอร์มแก้ไขอุปกรณ์เดิม + แจ้งเตือน SIM หมดอายุใน src/lib/alerts.ts) กลับไปให้ ป้องกันข้อมูล 2 ที่ไม่ตรงกัน
 * โดยไม่ต้องแก้จุดอื่นอีก 15 ไฟล์ที่ยังอ่าน column เดิมอยู่
 */
async function mirrorToAssetDetail(tx: Prisma.TransactionClient, assetId: number, input: SimInput) {
  const asset = await tx.asset.findUnique({ where: { id: assetId }, select: { category: { select: { code: true } } } });
  if (!asset) return;
  const code = asset.category.code;
  if (MOBILE_CATEGORY_CODES.has(code)) {
    await tx.assetMobileDetail.upsert({
      where: { assetId },
      create: {
        assetId, phoneNumber: input.phoneNumber, imei: input.imei, simType: input.simType,
        simPackage: input.packageName, simPackagePrice: input.monthlyPrice, simBillingCycle: input.billingCycle,
        simExpiry: input.expiryDate ? new Date(input.expiryDate) : null, companyOwned: input.companyOwned,
      },
      update: {
        phoneNumber: input.phoneNumber, imei: input.imei, simType: input.simType,
        simPackage: input.packageName, simPackagePrice: input.monthlyPrice, simBillingCycle: input.billingCycle,
        simExpiry: input.expiryDate ? new Date(input.expiryDate) : null, companyOwned: input.companyOwned,
      },
    });
  } else if (code === NETWORK_CATEGORY_CODE) {
    await tx.assetNetworkDetail.upsert({
      where: { assetId },
      create: { assetId, simNumber: input.phoneNumber, simRenewalDate: input.expiryDate ? new Date(input.expiryDate) : null },
      update: { simNumber: input.phoneNumber, simRenewalDate: input.expiryDate ? new Date(input.expiryDate) : null },
    });
  }
}

/**
 * ล้างสำเนาข้อมูลซิมที่ mirrorToAssetDetail เคยเขียนลงอุปกรณ์ — เรียกเมื่อซิมถูกลบหรือย้าย/ปลดออกจากเครื่องนั้น
 * เดิมไม่ล้าง: simExpiry/simRenewalDate ค้างบนเครื่องเดิม แจ้งเตือน "ซิมใกล้หมดอายุ" (alerts.ts อ่านจากคอลัมน์
 * ของอุปกรณ์) จึงยังเด้งต่อทั้งที่ซิมถูกลบหรือย้ายไปเครื่องอื่นแล้ว
 * ล้างเฉพาะฟิลด์ของซิม — phoneNumber/IMEI/companyOwned ของมือถือคงไว้ (เป็นข้อมูลของตัวเครื่องด้วย)
 */
async function clearAssetSimMirror(tx: Prisma.TransactionClient, assetId: number) {
  await tx.assetMobileDetail.updateMany({
    where: { assetId },
    data: { simExpiry: null, simType: null, simPackage: null, simPackagePrice: null, simBillingCycle: null },
  });
  await tx.assetNetworkDetail.updateMany({ where: { assetId }, data: { simNumber: null, simRenewalDate: null } });
}

/** สำเนาซิมอยู่บนหน้าอุปกรณ์และศูนย์แจ้งเตือนด้วย — ทั้งคู่ครอบ unstable_cache ต้องล้างแท็กคู่กับ revalidatePath */
function revalidateSimAssetMirror() {
  revalidatePath("/assets", "layout");
  updateTag(PAGE_CACHE_TAGS.assets);
  updateTag("dashboard-alerts");
}

/** อุปกรณ์ (มือถือ/แท็บเล็ต/เครือข่าย) ที่ยังไม่มีซิมผูกอยู่ — ตัวเลือกในฟอร์ม "ผูกกับอุปกรณ์" */
export async function listUnlinkedSimAssets() {
  await requireCap("network:update");
  return prisma.asset.findMany({
    where: {
      category: { code: { in: [...MOBILE_CATEGORY_CODES, NETWORK_CATEGORY_CODE] } },
      sim: null,
    },
    select: { id: true, assetId: true, deviceName: true, brand: true, series: true, location: true, category: { select: { nameTh: true } }, department: { select: { name: true } } },
    orderBy: { assetId: "asc" },
  });
}

export async function createSim(input: SimInput): Promise<ActionResult> {
  try {
    const op = await requireCap("network:create");
    const err = validate(input);
    if (err) return { success: false, error: err };
    const id = await prisma.$transaction(async (tx) => {
      const row = await tx.sim.create({
        data: {
          phoneNumber: input.phoneNumber.trim(), imei: input.imei?.trim() || null, carrier: input.carrier?.trim() || null,
          simType: input.simType || null, packageName: input.packageName?.trim() || null,
          monthlyPrice: input.monthlyPrice, billingCycle: input.billingCycle || null,
          expiryDate: input.expiryDate ? new Date(input.expiryDate) : null, companyOwned: input.companyOwned,
          status: input.status, holderEmployeeId: input.holderEmployeeId, assetId: input.assetId,
          notes: input.notes?.trim() || null,
        },
      });
      if (input.assetId) await mirrorToAssetDetail(tx, input.assetId, input);
      return row.id;
    });
    await logAudit({ entity: "sim", entityId: id, action: "create", byEmail: op.email, summary: `เพิ่มซิม ${input.phoneNumber}` });
    revalidatePath("/network/phone-directory");
    updateTag(PAGE_CACHE_TAGS.phoneDirectory);
    revalidateSimAssetMirror();
    return { success: true, id };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { success: false, error: "มีเบอร์นี้อยู่แล้วในระบบ" };
    return { success: false, error: (e as Error).message };
  }
}

export async function updateSim(id: number, input: SimInput): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const err = validate(input);
    if (err) return { success: false, error: err };
    await prisma.$transaction(async (tx) => {
      const before = await tx.sim.findUnique({ where: { id }, select: { assetId: true } });
      // ย้ายซิมไปเครื่องอื่น/ปลดออก → ล้างสำเนาบนเครื่องเดิม (ดู clearAssetSimMirror)
      if (before?.assetId != null && before.assetId !== input.assetId) await clearAssetSimMirror(tx, before.assetId);
      await tx.sim.update({
        where: { id },
        data: {
          phoneNumber: input.phoneNumber.trim(), imei: input.imei?.trim() || null, carrier: input.carrier?.trim() || null,
          simType: input.simType || null, packageName: input.packageName?.trim() || null,
          monthlyPrice: input.monthlyPrice, billingCycle: input.billingCycle || null,
          expiryDate: input.expiryDate ? new Date(input.expiryDate) : null, companyOwned: input.companyOwned,
          status: input.status, holderEmployeeId: input.holderEmployeeId, assetId: input.assetId,
          notes: input.notes?.trim() || null,
        },
      });
      if (input.assetId) await mirrorToAssetDetail(tx, input.assetId, input);
    });
    await logAudit({ entity: "sim", entityId: id, action: "update", byEmail: op.email, summary: `แก้ไขซิม ${input.phoneNumber}` });
    revalidatePath("/network/phone-directory");
    updateTag(PAGE_CACHE_TAGS.phoneDirectory);
    revalidateSimAssetMirror();
    return { success: true };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { success: false, error: "มีเบอร์นี้อยู่แล้วในระบบ" };
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteSim(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("network:delete");
    const row = await prisma.$transaction(async (tx) => {
      const r = await tx.sim.update({ where: { id }, data: { deletedAt: new Date() } });
      // ซิมที่ลบแล้วต้องไม่แจ้งเตือนหมดอายุต่อจากสำเนาบนเครื่อง (ดู clearAssetSimMirror)
      if (r.assetId != null) await clearAssetSimMirror(tx, r.assetId);
      return r;
    });
    await logAudit({ entity: "sim", entityId: id, action: "delete", byEmail: op.email, summary: `ลบซิม ${row.phoneNumber}` });
    revalidatePath("/network/phone-directory");
    updateTag(PAGE_CACHE_TAGS.phoneDirectory);
    revalidateSimAssetMirror();
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
