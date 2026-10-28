"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { encrypt, decrypt } from "@/lib/crypto";
import { entitledWithAddons, toAddonRow } from "@/lib/software/addons.pure";
import { todayISOInThailand } from "@/lib/utils";

type Result = { ok: boolean; error?: string; added?: number };

/** 5 ตัวท้ายไว้โชว์โดยไม่ต้องถอดรหัส (product key มักโชว์ท้าย ...ABCDE) */
function maskTail(key: string): string {
  const clean = key.trim();
  return clean.length <= 5 ? clean : `…${clean.slice(-5)}`;
}

/** เพิ่มคีย์เข้าคลัง — วางได้หลายคีย์ (บรรทัดละคีย์) */
export async function addLicenseKeys(licenseId: number, keysText: string): Promise<Result> {
  try {
    const { email } = await requireCap("software:create");
    const lic = await prisma.softwareLicense.findUnique({ where: { id: licenseId }, select: { id: true, softwareName: true, totalSeats: true, expiryDate: true, addons: true } });
    if (!lic) return { ok: false, error: "ไม่พบรายการซอฟต์แวร์" };
    // โควต้า = สิทธิ์รวมแพ็กเสริมที่เพิ่มที่นั่ง (@db.Date ตัดส่วนวันที่ตรง ๆ ได้)
    const quota = entitledWithAddons(lic.totalSeats, lic.expiryDate ? lic.expiryDate.toISOString().slice(0, 10) : null, lic.addons.map(toAddonRow), todayISOInThailand());

    const rawKeys = keysText
      .split(/[\r\n]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    if (rawKeys.length === 0) return { ok: false, error: "ไม่มีคีย์ให้เพิ่ม" };
    // กันวางคีย์เดียวกันซ้ำในชุดที่กำลังเพิ่ม (เผลอ paste ซ้ำ) — เช็คข้าม batch กับของเดิมในคลังทำไม่ได้
    // เพราะ keyEnc เข้ารหัสด้วย random IV ทุกครั้ง เทียบ ciphertext ตรงๆ ไม่ได้อยู่แล้วโดยธรรมชาติ
    const keys = Array.from(new Set(rawKeys));

    if (quota != null) {
      const existing = await prisma.licenseKey.count({ where: { licenseId } });
      if (existing + keys.length > quota) {
        return { ok: false, error: `เกินโควต้า — ซื้อไว้ ${quota} seat มีในคลังแล้ว ${existing} คีย์ เพิ่มได้อีกไม่เกิน ${Math.max(0, quota - existing)} คีย์` };
      }
    }

    const data = keys.map((k) => ({
      licenseId,
      keyEnc: encrypt(k)!,
      keyMasked: maskTail(k),
      status: "available" as const,
    }));
    await prisma.licenseKey.createMany({ data });
    await logAudit({ entity: "software", entityId: licenseId, action: "create", byEmail: email, summary: `เพิ่มคีย์เข้าคลัง ${data.length} รายการ (${lic.softwareName ?? ""})` });
    revalidatePath("/software");
    return { ok: true, added: data.length };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ผูกคีย์กับคอมพิวเตอร์ (assign) */
export async function assignLicenseKey(keyId: number, assetDbId: number): Promise<Result> {
  try {
    const { email } = await requireCap("software:create");
    const asset = await prisma.asset.findUnique({ where: { id: assetDbId }, select: { id: true, assetId: true } });
    if (!asset) return { ok: false, error: "ไม่พบเครื่อง" };
    // เดิมไม่เช็คสถานะคีย์ก่อน update — สองคนกด assign คีย์เดียวกันพร้อมกัน (หรือคีย์ที่ assigned
    // อยู่แล้ว) จะถูกเขียนทับเงียบๆ ไปเครื่องใหม่ ทำให้เครื่องเดิมยังคิดว่ามี license แต่จริงๆ ย้ายไปแล้ว
    // updateMany + where status:"available" เป็น atomic เช็ค-แล้ว-เขียนในคำสั่งเดียว กัน race ได้จริง
    const res = await prisma.licenseKey.updateMany({
      where: { id: keyId, status: "available" },
      data: { status: "assigned", assetDbId, assignedAt: new Date() },
    });
    if (res.count === 0) return { ok: false, error: "คีย์นี้ถูกใช้ไปแล้วหรือไม่มีอยู่ในคลัง — รีเฟรชแล้วลองใหม่" };
    await logAudit({ entity: "software", entityId: keyId, action: "update", byEmail: email, summary: `ผูกคีย์กับเครื่อง ${asset.assetId}` });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ถอดคีย์กลับเข้าคลัง (unassign) */
export async function unassignLicenseKey(keyId: number): Promise<Result> {
  try {
    const { email } = await requireCap("software:update");
    await prisma.licenseKey.update({
      where: { id: keyId },
      data: { status: "available", assetDbId: null, assignedAt: null },
    });
    await logAudit({ entity: "software", entityId: keyId, action: "update", byEmail: email, summary: "ถอดคีย์กลับเข้าคลัง" });
    revalidatePath("/software");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ลบคีย์ออกจากคลัง */
export async function deleteLicenseKey(keyId: number): Promise<Result> {
  try {
    const { email } = await requireCap("software:delete");
    await prisma.licenseKey.delete({ where: { id: keyId } });
    await logAudit({ entity: "software", entityId: keyId, action: "delete", byEmail: email, summary: "ลบคีย์ออกจากคลัง" });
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
