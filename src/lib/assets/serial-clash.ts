import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normSerial } from "@/lib/data-quality/predicates";

/**
 * หา asset ที่ใช้เลข S/N เดียวกันอยู่แล้ว (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย เหมือน findDuplicateSerials
 * ของ data-quality audit) — เช็คเฉพาะ active/spare (ตามสโคปเดียวกับ audit rule "duplicate-serial")
 * เพราะเครื่อง retired/lost อาจมีการนำ S/N มาใช้ซ้ำจริงๆ (เช่นอะไหล่ถอดย้าย) ไม่ใช่ความผิดพลาดเสมอไป
 *
 * ⚠️ เหตุผลที่อยู่ไฟล์นี้ ไม่ใช่ `actions/assets.ts`: ทุก `export` ในไฟล์ `"use server"` กลายเป็น RPC
 * endpoint ที่เบราว์เซอร์เรียกตรงได้ ฟังก์ชันนี้ไม่มี guard ของตัวเอง (ผู้เรียกเป็นคนตรวจสิทธิ์มาก่อน
 * แล้ว) จึงต้องเป็น library ธรรมดา — แพทเทิร์นเดียวกับ `assets/component-spec-sync.ts`
 *
 * รับ `db` ได้ทั้ง prisma ตรงๆ หรือ tx จาก `$transaction` เพราะ `closeRepair` เรียกจากในทรานแซกชัน
 * (เขียนทับ S/N ของเครื่องตอนรับคืนแบบ "ได้ของทดแทน")
 */
export async function findActiveSerialClash(
  serialNo: string | null | undefined,
  excludeAssetId?: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<string | null> {
  const key = normSerial(serialNo ?? null);
  if (!key) return null;
  const rows = await db.asset.findMany({
    where: { status: { in: ["active", "spare"] }, serialNo: { not: null } },
    select: { assetId: true, serialNo: true },
  });
  const clash = rows.find((r) => normSerial(r.serialNo) === key && r.assetId !== excludeAssetId);
  return clash?.assetId ?? null;
}
