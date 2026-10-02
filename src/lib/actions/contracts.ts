"use server";

import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { nextContractNo, parseContractRunning } from "@/lib/utils/contract-no";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

export type ActionResult = { success: boolean; error?: string; id?: number };

export type ContractInput = {
  title: string;
  kind: "isp" | "ma" | "lease" | "support" | "other";
  vendorId?: number | null;
  vendorName?: string | null;
  siteId?: number | null;
  slaTerms?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  contactNote?: string | null;
  value?: number | null;
  billingCycle?: string | null;
  startDate: string;
  endDate: string;
  autoRenew?: boolean;
  notes?: string | null;
  assetIds?: number[];
};

function revalidateAll(assetIds?: number[]) {
  revalidatePath("/vendors", "layout");
  updateTag(PAGE_CACHE_TAGS.vendors);
  // /contracts (ทะเบียนสัญญาแยกออกมาแล้ว 2569-09-23) + หน้าเต็มรายฉบับ — ต้อง updateTag คู่กันเสมอ
  // เพราะ unstable_cache/Data Cache ไม่ถูก revalidatePath ล้างให้เอง (ดูคอมเมนต์ที่ page-cache-tags.ts)
  revalidatePath("/contracts", "layout");
  revalidatePath("/contracts/[contractNo]", "page");
  updateTag(PAGE_CACHE_TAGS.contracts);
  updateTag("dashboard-alerts"); // getCachedAlerts ใช้โดย /alerts, /today, /dashboard พร้อมกัน
  revalidatePath("/alerts");
  revalidatePath("/today");
  // "/assets/item/[assetId]" คือ dynamic route pattern — ต้องส่งแบบนี้ + type "page" เพื่อ revalidate
  // ทุกหน้าที่ match (asset.id เป็นตัวเลข แต่พารามิเตอร์จริงของ route คือรหัส asset แบบ string ไม่รู้ค่าตรงนี้)
  if (assetIds?.length) revalidatePath("/assets/item/[assetId]", "page");
}

export async function createContract(input: ContractInput): Promise<ActionResult> {
  try {
    const op = await requireCap("contract:create");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อสัญญา" };
    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    if (endDate < startDate) return { success: false, error: "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม" };

    const buddhistYear = startDate.getFullYear() + 543;
    let createdId: number | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        const latest = await prisma.contract.findFirst({
          where: { contractNo: { startsWith: `CT-${buddhistYear}-` } },
          orderBy: { contractNo: "desc" },
          select: { contractNo: true },
        });
        const lastRunning = latest ? parseContractRunning(latest.contractNo, buddhistYear) : 0;
        const contractNo = nextContractNo(startDate.getFullYear(), lastRunning);

        const created = await prisma.contract.create({
          data: {
            contractNo, title, kind: input.kind,
            vendorId: input.vendorId ?? null, vendorName: input.vendorName?.trim() || null,
            siteId: input.siteId ?? null,
            slaTerms: input.slaTerms?.trim() || null,
            contactName: input.contactName?.trim() || null,
            contactPhone: input.contactPhone?.trim() || null,
            contactEmail: input.contactEmail?.trim() || null,
            contactNote: input.contactNote?.trim() || null,
            value: input.value ?? null,
            billingCycle: input.billingCycle?.trim() || null,
            startDate, endDate,
            autoRenew: input.autoRenew ?? false,
            notes: input.notes?.trim() || null,
            createdByEmail: op.email ?? null,
            assets: input.assetIds?.length ? { create: input.assetIds.map((assetId) => ({ assetId })) } : undefined,
          },
          select: { id: true },
        });
        createdId = created.id;
        break;
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue;
        throw e;
      }
    }
    // เดิมไฟล์นี้ไม่เคยลง audit log เลยสักจุด (ต่างจาก vendor.ts ที่ลงครบ) — ให้หน้าเต็ม
    // /contracts/[contractNo] มี "ประวัติการแก้ไข" ให้แสดงได้จริง (2569-09-23)
    await logAudit({ entity: "contract", entityId: createdId, entityRef: undefined, action: "create", byEmail: op.email, summary: `สร้างสัญญา ${title}` });
    revalidateAll(input.assetIds);
    return { success: true, id: createdId };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateContract(id: number, input: ContractInput): Promise<ActionResult> {
  try {
    const op = await requireCap("contract:update");
    const title = input.title.trim();
    if (!title) return { success: false, error: "กรุณากรอกชื่อสัญญา" };
    const startDate = new Date(input.startDate);
    const endDate = new Date(input.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) return { success: false, error: "วันที่ไม่ถูกต้อง" };
    if (endDate < startDate) return { success: false, error: "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม" };

    const existing = await prisma.contract.findUnique({ where: { id }, select: { deletedAt: true } });
    if (!existing || existing.deletedAt) return { success: false, error: "ไม่พบสัญญา" };

    await prisma.$transaction([
      prisma.contractAsset.deleteMany({ where: { contractId: id } }),
      prisma.contract.update({
        where: { id },
        data: {
          title, kind: input.kind,
          vendorId: input.vendorId ?? null, vendorName: input.vendorName?.trim() || null,
          siteId: input.siteId ?? null,
          slaTerms: input.slaTerms?.trim() || null,
          contactName: input.contactName?.trim() || null,
          contactPhone: input.contactPhone?.trim() || null,
          contactEmail: input.contactEmail?.trim() || null,
          contactNote: input.contactNote?.trim() || null,
          value: input.value ?? null,
          billingCycle: input.billingCycle?.trim() || null,
          startDate, endDate,
          autoRenew: input.autoRenew ?? false,
          notes: input.notes?.trim() || null,
          assets: input.assetIds?.length ? { create: input.assetIds.map((assetId) => ({ assetId })) } : undefined,
        },
      }),
    ]);
    await logAudit({ entity: "contract", entityId: id, action: "update", byEmail: op.email, summary: `แก้ไขสัญญา ${title}` });
    revalidateAll(input.assetIds);
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteContract(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("contract:delete");
    const existing = await prisma.contract.findUnique({ where: { id }, select: { title: true, assets: { select: { assetId: true } } } });
    if (!existing) return { success: false, error: "ไม่พบสัญญา" };
    await prisma.contract.update({ where: { id }, data: { deletedAt: new Date() } });
    await logAudit({ entity: "contract", entityId: id, action: "delete", byEmail: op.email, summary: `ลบสัญญา ${existing.title} (ย้ายเข้าถังขยะ)` });
    revalidateAll(existing.assets.map((a) => a.assetId));
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}
