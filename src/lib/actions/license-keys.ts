"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { encrypt, decrypt } from "@/lib/crypto";

type Result = { ok: boolean; error?: string; added?: number };

/** 5 ตัวท้ายไว้โชว์โดยไม่ต้องถอดรหัส (product key มักโชว์ท้าย ...ABCDE) */
function maskTail(key: string): string {
  const clean = key.trim();
  return clean.length <= 5 ? clean : `…${clean.slice(-5)}`;
}

/** เพิ่มคีย์เข้าคลัง — วางได้หลายคีย์ (บรรทัดละคีย์) */
export async function addLicenseKeys(licenseId: number, keysText: string): Promise<Result> {
  try {
    await requireCap("software:write");
    const lic = await prisma.softwareLicense.findUnique({ where: { id: licenseId }, select: { id: true } });
    if (!lic) return { ok: false, error: "ไม่พบรายการซอฟต์แวร์" };

    const keys = keysText
      .split(/[\r\n]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    if (keys.length === 0) return { ok: false, error: "ไม่มีคีย์ให้เพิ่ม" };

    const data = keys.map((k) => ({
      licenseId,
      keyEnc: encrypt(k)!,
      keyMasked: maskTail(k),
      status: "available" as const,
    }));
    await prisma.licenseKey.createMany({ data });
    revalidatePath("/software");
    return { ok: true, added: data.length };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ผูกคีย์กับคอมพิวเตอร์ (assign) */
export async function assignLicenseKey(keyId: number, assetDbId: number): Promise<Result> {
  try {
    await requireCap("software:write");
    const asset = await prisma.asset.findUnique({ where: { id: assetDbId }, select: { id: true } });
    if (!asset) return { ok: false, error: "ไม่พบเครื่อง" };
    await prisma.licenseKey.update({
      where: { id: keyId },
      data: { status: "assigned", assetDbId, assignedAt: new Date() },
    });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ถอดคีย์กลับเข้าคลัง (unassign) */
export async function unassignLicenseKey(keyId: number): Promise<Result> {
  try {
    await requireCap("software:write");
    await prisma.licenseKey.update({
      where: { id: keyId },
      data: { status: "available", assetDbId: null, assignedAt: null },
    });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ลบคีย์ออกจากคลัง */
export async function deleteLicenseKey(keyId: number): Promise<Result> {
  try {
    await requireCap("software:write");
    await prisma.licenseKey.delete({ where: { id: keyId } });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ถอดรหัสดูคีย์เต็ม (staff เท่านั้น) */
export async function revealLicenseKey(keyId: number): Promise<{ ok: boolean; key?: string; error?: string }> {
  try {
    const { email } = await requireCap("secret:reveal");
    const row = await prisma.licenseKey.findUnique({ where: { id: keyId }, select: { keyEnc: true } });
    if (!row) return { ok: false, error: "ไม่พบคีย์" };
    await logAudit({ entity: "software", entityId: keyId, action: "view", summary: "เปิดดู license key", byEmail: email });
    return { ok: true, key: decrypt(row.keyEnc) ?? "" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
