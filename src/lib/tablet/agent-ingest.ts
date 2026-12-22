import "server-only";
import { prisma } from "@/lib/prisma";
import { provisionTabletAsset, TABLET_CATEGORY_CODE } from "./provision";

/** ตัดค่าที่มาจากแอปบนเครื่องก่อนแตะ DB (ไม่เชื่อ payload จากเครื่อง) */
export function clampText(v: unknown, max: number): string | null {
  if (typeof v === "number" && Number.isFinite(v)) v = String(v);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

/** ตำแหน่งจากแอป: ข้อความ หรือ { lat, lng/lon/longitude } */
export function formatLocation(v: unknown): string | null {
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const lat = Number(o.lat ?? o.latitude);
    const lng = Number(o.lng ?? o.lon ?? o.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return `${lat},${lng}`;
    return null;
  }
  return clampText(v, 200);
}

/** แบตเตอรี่ 0–100 เสมอ — ค่านอกช่วง/ไม่ใช่ตัวเลข = ไม่แตะค่าเดิม */
export function clampBattery(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
}

/**
 * หาแถวควบคุมของเครื่องจาก serial — ลำดับ: (1) มีแถวอยู่แล้ว (2) มีทรัพย์สินแท็บเล็ตที่ serial ตรงในทะเบียน → ผูกให้
 * (3) ไม่มีเลย → เพิ่มเครื่องใหม่เข้าทะเบียนอัตโนมัติตามสัญญาเดิมของระบบเก่า (สถานะ ว่าง)
 */
export async function ensureTabletDevice(serialNumber: string, fcmToken?: string | null): Promise<number> {
  const existing = await prisma.assetTabletDevice.findUnique({ where: { serialNumber }, select: { assetId: true } });
  if (existing) return existing.assetId;

  const registered = await prisma.asset.findFirst({
    where: { serialNo: serialNumber, category: { code: TABLET_CATEGORY_CODE }, tabletDevice: null, status: { notIn: ["retired", "lost", "transferred"] } },
    select: { id: true },
  });
  if (registered) {
    try {
      await prisma.assetTabletDevice.create({ data: { assetId: registered.id, serialNumber, fcmToken: fcmToken ?? null } });
      return registered.id;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
      // อีกคำขอผูกไปก่อนแล้ว — อ่านซ้ำ
      const again = await prisma.assetTabletDevice.findUnique({ where: { serialNumber }, select: { assetId: true } });
      if (again) return again.assetId;
      throw e;
    }
  }
  try {
    return (await provisionTabletAsset(prisma, { serialNumber, fcmToken })).assetId;
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") {
      const again = await prisma.assetTabletDevice.findUnique({ where: { serialNumber }, select: { assetId: true } });
      if (again) return again.assetId;
    }
    throw e;
  }
}
