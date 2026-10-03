import "server-only";
import { prisma } from "@/lib/prisma";
import fixture from "./__fixtures__/rs1221-load-info.json";
import { DEFAULT_LOW_SPACE_GB, GIB, mapDsmLoadInfo, type DiskHealth } from "./dsm-map";
import { thaiDayStartIso } from "./report-util";
import type { NasViewData } from "@/components/storage/nas-status-view";

/** ข้อมูลฝั่งจัดการของ NAS ที่เลือก (serialize ได้ทั้งหมด) */
export type NasAdminInfo = {
  id: number;
  name: string;
  lowSpaceThresholdGb: number;
  diskWarrantyYears: number;
  /** รหัสอุปกรณ์ในทะเบียนที่ผูกไว้ */
  assetCode: string | null;
  lastReportAt: string | null;
  collectedAt: string | null;
  lastMapError: string | null;
  lastCollectorError: string | null;
  hasPayload: boolean;
};

export type NasPageData = {
  devices: { id: number; name: string }[];
  /** null = ยังไม่มี NAS ในระบบ */
  admin: NasAdminInfo | null;
  /** null = ยังไม่มีรายงานที่แปลงได้ */
  view: NasViewData | null;
  nowMs: number;
};

const HISTORY_DAYS = 400;

/**
 * จุดเดียวที่ป้อนข้อมูลให้หน้า /network/nas — ไม่แคช (สถานะต้องสดเสมอ)
 * ยังไม่มี NAS ในฐานข้อมูล + โหมดพัฒนา → คืนข้อมูลตัวอย่างจากผลจริงของ RS1221RP+ (production ไม่โชว์ตัวเลขตัวอย่างเด็ดขาด)
 */
export async function loadNasPageData(requestedId?: number): Promise<NasPageData> {
  const devices = await prisma.nasDevice.findMany({ select: { id: true, name: true }, orderBy: { id: "asc" } });
  const nowMs = Date.now();
  if (devices.length === 0) {
    if (process.env.NODE_ENV === "production") return { devices, admin: null, view: null, nowMs };
    const r = mapDsmLoadInfo(fixture, { lowSpaceThresholdGb: DEFAULT_LOW_SPACE_GB });
    return {
      devices,
      admin: null,
      nowMs,
      view: r.ok ? { ...r.value, reportedAt: new Date(nowMs - 5 * 60_000).toISOString(), nowMs, lowSpaceThresholdGb: DEFAULT_LOW_SPACE_GB, preview: true } : null,
    };
  }

  const id = devices.some((d) => d.id === requestedId) ? requestedId! : devices[0].id;
  const d = await prisma.nasDevice.findUniqueOrThrow({
    where: { id },
    include: {
      asset: { select: { assetId: true } },
      disks: { orderBy: { slot: "asc" } },
      pools: { orderBy: { id: "asc" } },
      volumes: { orderBy: { id: "asc" } },
    },
  });
  const admin: NasAdminInfo = {
    id: d.id,
    name: d.name,
    lowSpaceThresholdGb: d.lowSpaceThresholdGb,
    diskWarrantyYears: d.diskWarrantyYears,
    assetCode: d.asset?.assetId ?? null,
    lastReportAt: d.lastReportAt?.toISOString() ?? null,
    collectedAt: d.collectedAt?.toISOString() ?? null,
    lastMapError: d.lastMapError,
    lastCollectorError: d.lastCollectorError,
    hasPayload: d.lastPayload != null,
  };
  if (d.disks.length === 0 && d.volumes.length === 0) return { devices, admin, view: null, nowMs };

  // ประวัติรายวัน: รวมทุกวอลุ่มของเครื่องต่อวัน (หน้าจอแสดงยอดรวมทั้งเครื่อง)
  const since = new Date(nowMs - HISTORY_DAYS * 86_400_000);
  const snaps = await prisma.nasVolumeSnapshot.groupBy({
    by: ["day"],
    where: { volume: { nasId: d.id }, day: { gte: since } },
    _sum: { usedGb: true, sizeGb: true },
    orderBy: { day: "asc" },
  });

  const view: NasViewData = {
    model: d.model ?? "Synology",
    name: d.hostname,
    bayCount: d.bayCount > 0 ? d.bayCount : Math.max(d.disks.length, 1),
    dsmVersion: d.dsmVersion,
    health: d.health === "degraded" ? "degraded" : "ok",
    reasons: d.reasons,
    disks: d.disks.map((x) => ({
      slot: x.slot,
      deviceId: x.deviceId,
      vendor: x.vendor,
      model: x.model,
      serial: x.serial,
      sizeBytes: x.sizeGb * GIB,
      sizeGb: x.sizeGb,
      nominalTb: x.nominalTb,
      diskType: x.diskType,
      isSsd: x.isSsd,
      health: x.health as DiskHealth,
      status: x.status,
      smartStatus: x.smartStatus,
      temperatureC: x.temperatureC,
      powerOnHours: x.powerOnHours,
      remainLifePct: x.remainLifePct,
      poolKey: x.poolKey,
      note: x.note,
    })),
    pools: d.pools.map((p) => ({
      key: p.key,
      name: p.name,
      raidType: p.raidType,
      deviceType: p.deviceType,
      status: p.status,
      ok: p.ok,
      rebuilding: p.rebuilding,
      faultTolerance: p.faultTolerance,
      diskSlots: p.diskSlots,
      sizeBytes: p.sizeGb * GIB,
      sizeGb: p.sizeGb,
      usedGb: p.usedGb,
    })),
    volumes: d.volumes.map((v) => ({
      key: v.key,
      name: v.name,
      poolKey: v.poolKey,
      fsType: v.fsType,
      status: v.status,
      ok: v.ok,
      readOnly: v.readOnly,
      sizeBytes: v.sizeGb * GIB,
      usedBytes: v.usedGb * GIB,
      sizeGb: v.sizeGb,
      usedGb: v.usedGb,
      freeGb: v.freeGb,
      isLowSpace: v.isLowSpace,
    })),
    // เวลาของ "ข้อมูล" ไม่ใช่เวลาที่ตัวส่งติดต่อมา — ถ้าสคริปต์บน NAS หยุด หน้าจะเห็นว่าข้อมูลเก่าจริง
    reportedAt: (d.collectedAt ?? d.lastReportAt)?.toISOString() ?? null,
    nowMs,
    lowSpaceThresholdGb: d.lowSpaceThresholdGb,
    diskWarrantyYears: d.diskWarrantyYears,
    history: snaps.map((s) => ({ day: thaiDayStartIso(s.day), usedGb: s._sum.usedGb ?? 0, sizeGb: s._sum.sizeGb ?? 0 })),
  };
  return { devices, admin, view, nowMs };
}
