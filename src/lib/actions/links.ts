"use server";

import { revalidatePath, updateTag } from "next/cache";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth } from "./_session";
import { wouldCreateCycle } from "@/lib/assets/link-cycle";
import { logAudit } from "./audit";

type ActionResult = { ok: boolean; error?: string };

/**
 * ผูกอุปกรณ์เข้ากับอุปกรณ์หลัก — ผูกได้ทุกหมวดกับทุกหมวด (เดิมจำกัดว่าตัวหลักต้องเป็นคอมพิวเตอร์
 * เท่านั้น เปิดกว้างแล้วเพราะอุปกรณ์บางคู่ผูกกันเองโดยธรรมชาติไม่ใช่ผ่านคอม เช่น
 * บาร์โค้ดสแกนเนอร์ ↔ แท็บเล็ต) หนึ่งอุปกรณ์หลัก → ผูกลูกได้หลายชิ้น, ลูกมีพ่อได้แค่คนเดียว
 * (ย้ายพ่ออัตโนมัติถ้าผูกใหม่ทับของเดิม)
 */
export async function linkAssetToParent(input: {
  childAssetId: number;
  parentAssetId: number;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    if (input.childAssetId === input.parentAssetId) {
      return { ok: false, error: "ไม่สามารถผูกอุปกรณ์กับตัวเองได้" };
    }
    const cycle = await wouldCreateCycle(
      input.childAssetId,
      input.parentAssetId,
      async (id) => (await prisma.asset.findUnique({ where: { id }, select: { parentAssetId: true } }))?.parentAssetId ?? null,
    );
    if (cycle === "cycle") return { ok: false, error: "ผูกแล้วจะวนกลับมาหาตัวเอง (A → B → A) — ปลดการผูกเดิมก่อน" };
    if (cycle === "too-deep") return { ok: false, error: "ผูกซ้อนกันลึกเกินไป — ปลดการผูกบางชั้นก่อน" };
    const child = await prisma.asset.update({
      where: { id: input.childAssetId },
      data: { parentAssetId: input.parentAssetId },
      select: { assetId: true, parentAsset: { select: { assetId: true } } },
    });
    // ลงทั้งสองฝั่ง — เปิดหน้าเครื่องไหนก็เห็นว่าถูกผูกกับอะไร เมื่อไร
    const parentRef = child.parentAsset?.assetId ?? null;
    await logAudit({ entity: "asset", entityId: input.parentAssetId, entityRef: parentRef, action: "update", byEmail: email, summary: `ผูกอุปกรณ์ ${child.assetId} เข้ากับเครื่องนี้` });
    await logAudit({ entity: "asset", entityId: input.childAssetId, entityRef: child.assetId, action: "update", byEmail: email, summary: `ผูกเข้ากับ ${parentRef ?? "อุปกรณ์หลัก"}` });
    for (const p of input.revalidatePaths ?? []) revalidatePath(p);
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function unlinkDevice(input: {
  childAssetId: number;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    const { email } = await requireCap("asset:update");
    const before = await prisma.asset.findUnique({
      where: { id: input.childAssetId },
      select: { assetId: true, parentAssetId: true, parentAsset: { select: { assetId: true } } },
    });
    await prisma.asset.update({
      where: { id: input.childAssetId },
      data: { parentAssetId: null },
    });
    if (before?.parentAssetId != null) {
      const parentRef = before.parentAsset?.assetId ?? null;
      await logAudit({ entity: "asset", entityId: before.parentAssetId, entityRef: parentRef, action: "update", byEmail: email, summary: `ยกเลิกการผูกอุปกรณ์ ${before.assetId}` });
      await logAudit({ entity: "asset", entityId: input.childAssetId, entityRef: before.assetId, action: "update", byEmail: email, summary: `ยกเลิกการผูกกับ ${parentRef ?? "อุปกรณ์หลัก"}` });
    }
    for (const p of input.revalidatePaths ?? []) revalidatePath(p);
    updateTag(PAGE_CACHE_TAGS.assets);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ค้นหาอุปกรณ์ที่ยังไม่ถูกผูก (ทุกหมวด — เดิมจำกัดแค่ 02/03/04/05) มาผูกเป็นลูกของอุปกรณ์หลัก */
export async function searchLinkableDevices(query: string, opts?: { excludeAssetId?: number }): Promise<
  { id: number; assetId: string; categoryCode: string; categoryName: string; label: string }[]
> {
  await requireAuth();
  const rows = await prisma.asset.findMany({
    where: {
      parentAssetId: null,
      status: { in: ["spare", "active"] },
      ...(opts?.excludeAssetId != null ? { id: { not: opts.excludeAssetId } } : {}),
      OR: query
        ? [
            { assetId: { contains: query, mode: "insensitive" } },
            { brand: { contains: query, mode: "insensitive" } },
            { series: { contains: query, mode: "insensitive" } },
            { serialNo: { contains: query, mode: "insensitive" } },
          ]
        : undefined,
    },
    include: { category: true },
    orderBy: { assetId: "asc" },
    take: 25,
  });
  return rows.map((r) => ({
    id: r.id,
    assetId: r.assetId,
    categoryCode: r.category.code,
    categoryName: r.category.nameTh,
    label: [r.brand, r.series].filter(Boolean).join(" ") || r.deviceName || "-",
  }));
}
