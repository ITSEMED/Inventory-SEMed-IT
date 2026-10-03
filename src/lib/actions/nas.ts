"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { applyNasPayload, generateNasToken, hashNasToken } from "@/lib/nas/ingest";

type ActionResult = { ok: boolean; error?: string };

const PATH = "/network/nas";
/** เกณฑ์เตือนพื้นที่เหลือ: 1 GiB – 100 TiB */
const validThreshold = (n: number) => Number.isInteger(n) && n >= 1 && n <= 102_400;

/** เพิ่ม NAS ที่จะติดตาม — คืน token จริงครั้งนี้ครั้งเดียว (เอาไปใส่ตอนรัน setup.ps1 บนเครื่องตัวส่ง) */
export async function createNasDevice(input: { name: string; lowSpaceThresholdGb: number }): Promise<ActionResult & { id?: number; rawToken?: string }> {
  try {
    const op = await requireCap("network:create");
    const name = input.name.trim().slice(0, 80);
    if (!name) return { ok: false, error: "กรุณาตั้งชื่อ NAS" };
    if (!validThreshold(input.lowSpaceThresholdGb)) return { ok: false, error: "เกณฑ์เตือนพื้นที่เหลือไม่ถูกต้อง" };
    const rawToken = generateNasToken();
    const row = await prisma.nasDevice.create({
      data: { name, lowSpaceThresholdGb: input.lowSpaceThresholdGb, tokenHash: hashNasToken(rawToken), createdByEmail: op.email },
    });
    await logAudit({ entity: "nas_device", entityId: row.id, entityRef: name, action: "create", byEmail: op.email, summary: "เพิ่ม NAS ที่ติดตามสถานะ + ออก token" });
    revalidatePath(PATH);
    return { ok: true, id: row.id, rawToken };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ออก token ใหม่ — token เดิมใช้ไม่ได้ทันที ต้องรัน setup.ps1 ใหม่บนเครื่องตัวส่ง */
export async function regenerateNasToken(id: number): Promise<ActionResult & { rawToken?: string }> {
  try {
    const op = await requireCap("network:update");
    const rawToken = generateNasToken();
    const row = await prisma.nasDevice.update({ where: { id }, data: { tokenHash: hashNasToken(rawToken) }, select: { name: true } });
    await logAudit({ entity: "nas_device", entityId: id, entityRef: row.name, action: "update", byEmail: op.email, summary: "ออก token ใหม่ (token เดิมถูกยกเลิก)" });
    revalidatePath(PATH);
    return { ok: true, rawToken };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function updateNasDevice(
  id: number,
  input: { name: string; lowSpaceThresholdGb: number; diskWarrantyYears: number; /** รหัสอุปกรณ์ในทะเบียน (asset_id) — ว่าง = ไม่ผูก */ assetCode: string },
): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const name = input.name.trim().slice(0, 80);
    if (!name) return { ok: false, error: "กรุณาตั้งชื่อ NAS" };
    if (!validThreshold(input.lowSpaceThresholdGb)) return { ok: false, error: "เกณฑ์เตือนพื้นที่เหลือไม่ถูกต้อง" };
    if (!Number.isInteger(input.diskWarrantyYears) || input.diskWarrantyYears < 1 || input.diskWarrantyYears > 10) {
      return { ok: false, error: "อายุประกันดิสก์ต้องอยู่ระหว่าง 1–10 ปี" };
    }
    const before = await prisma.nasDevice.findUnique({ where: { id }, select: { lowSpaceThresholdGb: true, lastPayload: true, collectedAt: true } });
    if (!before) return { ok: false, error: "ไม่พบ NAS นี้" };

    let assetId: number | null = null;
    const code = input.assetCode.trim();
    if (code) {
      const asset = await prisma.asset.findUnique({ where: { assetId: code }, select: { id: true, nasDevice: { select: { id: true, name: true } } } });
      if (!asset) return { ok: false, error: `ไม่พบอุปกรณ์รหัส ${code} ในทะเบียน` };
      if (asset.nasDevice && asset.nasDevice.id !== id) return { ok: false, error: `อุปกรณ์รหัส ${code} ผูกกับ NAS "${asset.nasDevice.name}" อยู่แล้ว` };
      assetId = asset.id;
    }

    await prisma.nasDevice.update({ where: { id }, data: { name, lowSpaceThresholdGb: input.lowSpaceThresholdGb, diskWarrantyYears: input.diskWarrantyYears, assetId } });
    // เกณฑ์เปลี่ยน → คิดธง "พื้นที่ต่ำ" ใหม่จากข้อมูลดิบล่าสุด (เทียบด้วยไบต์จริง ไม่ใช่ค่าที่ปัดแล้ว)
    if (before.lowSpaceThresholdGb !== input.lowSpaceThresholdGb) {
      const remapped =
        before.lastPayload != null && before.collectedAt
          ? (await applyNasPayload(id, before.lastPayload, { lowSpaceThresholdGb: input.lowSpaceThresholdGb, collectedAt: before.collectedAt })).ok
          : false;
      // ไม่มีข้อมูลดิบ/ข้อมูลดิบล่าสุดแปลงไม่ได้ → คิดจากค่า GiB ที่เก็บไว้ (หยาบกว่าเล็กน้อย แต่เกณฑ์ใหม่ต้องมีผลทันที)
      if (!remapped) {
        await prisma.nasVolume.updateMany({ where: { nasId: id, freeGb: { lt: input.lowSpaceThresholdGb } }, data: { isLowSpace: true } });
        await prisma.nasVolume.updateMany({ where: { nasId: id, freeGb: { gte: input.lowSpaceThresholdGb } }, data: { isLowSpace: false } });
      }
    }
    await logAudit({
      entity: "nas_device", entityId: id, entityRef: name, action: "update", byEmail: op.email,
      summary: `แก้ไขการตั้งค่า NAS (เกณฑ์เตือน ${input.lowSpaceThresholdGb} GiB, ประกันดิสก์ ${input.diskWarrantyYears} ปี${code ? `, ผูกอุปกรณ์ ${code}` : ""})`,
    });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** แปลง payload ล่าสุดซ้ำ — ใช้หลังแก้ตัวแปลง (dsm-map.ts) แล้ว deploy โดยไม่ต้องรอรายงานรอบถัดไป */
export async function remapNasPayload(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("network:update");
    const d = await prisma.nasDevice.findUnique({ where: { id }, select: { name: true, lowSpaceThresholdGb: true, lastPayload: true, collectedAt: true, lastReportAt: true } });
    if (!d) return { ok: false, error: "ไม่พบ NAS นี้" };
    if (d.lastPayload == null) return { ok: false, error: "ยังไม่มีข้อมูลดิบจาก NAS ให้แปลง" };
    const r = await applyNasPayload(id, d.lastPayload, { lowSpaceThresholdGb: d.lowSpaceThresholdGb, collectedAt: d.collectedAt ?? d.lastReportAt ?? new Date() });
    await logAudit({ entity: "nas_device", entityId: id, entityRef: d.name, action: "update", byEmail: op.email, summary: r.ok ? "แปลงข้อมูลดิบล่าสุดซ้ำ" : `แปลงข้อมูลดิบซ้ำไม่ผ่าน: ${r.error}` });
    revalidatePath(PATH);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เลิกติดตาม NAS — ลบทั้งสถานะและประวัติพื้นที่รายวัน (กู้คืนไม่ได้) */
export async function deleteNasDevice(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("network:delete");
    const row = await prisma.nasDevice.delete({ where: { id }, select: { name: true } });
    await logAudit({ entity: "nas_device", entityId: id, entityRef: row.name, action: "delete", byEmail: op.email, summary: "เลิกติดตาม NAS (ลบสถานะและประวัติพื้นที่)" });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
