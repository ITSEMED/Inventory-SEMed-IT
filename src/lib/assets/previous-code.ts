import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * รหัสปัจจุบันของเครื่องที่เคยใช้รหัส `code` (เปลี่ยนรหัสแล้ว — Asset.previousAssetIds) · ไม่เคยมี → null
 * ใช้พาลิงก์เก่า (บุ๊กมาร์ก ข้อความ LINE เอกสารที่พิมพ์ลิงก์ไว้) ไปหน้าของรหัสใหม่แทน 404
 */
export async function currentCodeForPrevious(code: string): Promise<string | null> {
  const c = code.trim();
  if (!c) return null;
  const hit = await prisma.asset.findFirst({
    where: { previousAssetIds: { hasSome: [c, c.toUpperCase()] } },
    select: { assetId: true },
  });
  return hit?.assetId ?? null;
}
