"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap, requireAuth } from "./_session";

type ActionResult = { ok: boolean; error?: string };

/**
 * Link a device (monitor / UPS / peripheral) to a parent computer.
 * One computer → many devices; a device has at most one parent (auto-moves if
 * already linked elsewhere).
 */
export async function linkDeviceToComputer(input: {
  childAssetId: number;
  computerAssetId: number;
  revalidatePaths?: string[];
}): Promise<ActionResult> {
  try {
    await requireCap("asset:write");
    if (input.childAssetId === input.computerAssetId) {
      return { ok: false, error: "ไม่สามารถผูกอุปกรณ์กับตัวเองได้" };
    }
    const parent = await prisma.asset.findUniqueOrThrow({
      where: { id: input.computerAssetId },
      include: { category: true },
    });
    if (parent.category.code !== "01") {
      return { ok: false, error: "อุปกรณ์หลักต้องเป็นเครื่องคอมพิวเตอร์" };
    }
    await prisma.asset.update({
      where: { id: input.childAssetId },
      data: { parentAssetId: input.computerAssetId },
    });
    for (const p of input.revalidatePaths ?? []) revalidatePath(p);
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
    await requireCap("asset:write");
    await prisma.asset.update({
      where: { id: input.childAssetId },
      data: { parentAssetId: null },
    });
    for (const p of input.revalidatePaths ?? []) revalidatePath(p);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Search spare/available devices (categories 02/03/04/05) to link. */
export async function searchLinkableDevices(query: string): Promise<
  { id: number; assetId: string; categoryCode: string; label: string }[]
> {
  await requireAuth();
  const rows = await prisma.asset.findMany({
    where: {
      parentAssetId: null,
      category: { code: { in: ["02", "03", "04", "05"] } },
      status: { in: ["spare", "active"] },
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
    label: [r.brand, r.series].filter(Boolean).join(" ") || r.deviceName || "-",
  }));
}
