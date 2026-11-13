import { osSupportStatus } from "@/lib/os-support";
import { prisma } from "@/lib/prisma";
import type { AgentChangeKind, AgentChangeSeverity } from "@prisma/client";
import { isStalePatch } from "@/lib/agent-computers/change-detection";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { AGENT_HEALTH_THRESHOLDS_KEY, parseAgentHealthThresholds, type AgentHealthThresholds } from "@/lib/agent-computers/health-thresholds";
import { resolveDeviceType } from "@/lib/agent-computers/device-type";
import type { OverviewDevice } from "@/lib/agent-computers/overview-view.pure";
import { APPROVED_AGENT } from "@/lib/agent-computers/enrollment";
import { AGENT_SILENT_DAYS } from "@/lib/agent-computers/thresholds.pure";

/** ~2x heartbeat cadence (20-30 min) — code constant, not a DB column, so it can be tuned freely. */
export const ONLINE_THRESHOLD_MINUTES = 45;

/** ไม่มี heartbeat นานเกินนี้ถือว่า "หายไปนาน" (ต่างจาก offline ปกติที่ปิดเครื่องพักเดียว) — ใช้กับ alert/digest เท่านั้น */
export const STALE_OFFLINE_DAYS = AGENT_SILENT_DAYS;

export type AgentDeviceRow = {
  id: number;
  deviceUid: string;
  hostname: string;
  ipAddress: string | null;
  manufacturer: string | null;
  model: string | null;
  osName: string | null;
  osRelease: string | null;
  osGenuine: boolean | null;
  officeGenuine: boolean | null;
  edrInstalled: boolean;
  lastPatchAt: Date | null;
  stalePatch: boolean;
  online: boolean;
  lastHeartbeatAt: Date | null;
  lastFullScanAt: Date | null;
  flagCount: number;
  agentVersion: string | null;
  agentOutdated: boolean;
};

function isOnline(lastHeartbeatAt: Date | null): boolean {
  if (!lastHeartbeatAt) return false;
  const diffMs = Date.now() - lastHeartbeatAt.getTime();
  return diffMs < ONLINE_THRESHOLD_MINUTES * 60 * 1000;
}

/** นาทีตั้งแต่ heartbeat ล่าสุด (null = ไม่เคยรายงานตัว) — หน้าจอรับเป็นตัวเลขสำเร็จ ไม่คำนวณจากเวลาของเบราว์เซอร์ */
export function silentMinutesOf(lastHeartbeatAt: Date | null, now: number = Date.now()): number | null {
  return lastHeartbeatAt ? Math.max(0, Math.floor((now - lastHeartbeatAt.getTime()) / 60000)) : null;
}

/** เวลาปัจจุบันของ server (ms) — ส่งให้หน้าจอใช้คำนวณ "กี่นาทีที่แล้ว" ให้ตรงกันทั้ง server และ client */
export function serverNowMs(): number {
  return Date.now();
}

export async function getAgentDevices(): Promise<AgentDeviceRow[]> {
  const devices = await prisma.agentDevice.findMany({
    where: APPROVED_AGENT,
    select: {
      id: true,
      deviceUid: true,
      hostname: true,
      ipAddress: true,
      manufacturer: true,
      model: true,
      osName: true,
      osRelease: true,
      osGenuine: true,
      officeGenuine: true,
      edrInstalled: true,
      lastPatchAt: true,
      lastHeartbeatAt: true,
      lastFullScanAt: true,
      agentVersion: true,
      _count: { select: { flags: true } },
    },
    orderBy: { hostname: "asc" },
  });

  return devices.map((d) => ({
    id: d.id,
    deviceUid: d.deviceUid,
    hostname: d.hostname,
    ipAddress: d.ipAddress,
    manufacturer: d.manufacturer,
    model: d.model,
    osName: d.osName,
    osRelease: d.osRelease,
    osGenuine: d.osGenuine,
    officeGenuine: d.officeGenuine,
    edrInstalled: d.edrInstalled,
    lastPatchAt: d.lastPatchAt,
    stalePatch: isStalePatch(d.lastPatchAt),
    online: isOnline(d.lastHeartbeatAt),
    lastHeartbeatAt: d.lastHeartbeatAt,
    lastFullScanAt: d.lastFullScanAt,
    flagCount: d._count.flags,
    agentVersion: d.agentVersion,
    agentOutdated: d.agentVersion != null && d.agentVersion !== AGENT_CURRENT_VERSION,
  }));
}


export type RolloutCoverageRow = {
  id: number;
  assetId: string;
  deviceName: string | null;
  serialNo: string | null;
  departmentName: string | null;
  siteName: string | null;
  assignedEmployeeName: string | null;
  status: string;
  /** ลง agent แล้วหรือยัง — แยกกลุ่มให้ดูออกชัดๆ ว่าเครื่องไหนติดตั้งแล้ว เครื่องไหนยังขาด */
  installed: boolean;
  deviceId: number | null;
  online: boolean | null;
  lastHeartbeatAt: Date | null;
};

/**
 * ความคืบหน้าติดตั้ง agent — เทียบ Asset หมวด "01 เครื่องคอมพิวเตอร์" (ที่ไม่ retired/lost แล้ว)
 * กับเครื่องที่มี AgentDevice ผูกอยู่จริง คืน "ทุก" เครื่องในหมวดนี้พร้อม flag `installed` (ไม่ใช่แค่รายการ
 * ที่ขาด) ให้หน้าเว็บโชว์ทั้งสองกลุ่มพร้อมกันในที่เดียว แยกด้วยสีให้ดูออกชัดว่าเครื่องไหนติดตั้งแล้ว/ยังขาด
 * (เดิมคืนแค่รายการที่ขาดอย่างเดียว ดูไม่ออกว่าเครื่องที่ติดตั้งแล้วมีอะไรบ้าง) — ไม่นับ retired/lost
 * เพราะเครื่องพวกนี้ไม่มีทางได้ลง agent อีกแล้ว
 */
export async function getRolloutCoverage(): Promise<{ covered: number; total: number; rows: RolloutCoverageRow[] }> {
  const assets = await prisma.asset.findMany({
    where: { category: { code: "01" }, status: { notIn: ["retired", "lost", "transferred"] } },
    select: {
      id: true,
      assetId: true,
      deviceName: true,
      serialNo: true,
      status: true,
      department: { select: { name: true } },
      site: { select: { name: true } },
      assignedEmployee: { select: { fullName: true } },
      agentDevice: { select: { id: true, lastHeartbeatAt: true } },
    },
    orderBy: { assetId: "asc" },
  });

  const rows = assets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    deviceName: a.deviceName,
    serialNo: a.serialNo,
    departmentName: a.department?.name ?? null,
    siteName: a.site?.name ?? null,
    assignedEmployeeName: a.assignedEmployee?.fullName ?? null,
    status: a.status,
    installed: !!a.agentDevice,
    deviceId: a.agentDevice?.id ?? null,
    online: a.agentDevice ? isOnline(a.agentDevice.lastHeartbeatAt) : null,
    lastHeartbeatAt: a.agentDevice?.lastHeartbeatAt ?? null,
  }));
  const covered = rows.filter((r) => r.installed).length;

  return { covered, total: assets.length, rows };
}


export type AgentChangeRow = {
  id: number;
  deviceId: number;
  hostname: string;
  kind: AgentChangeKind;
  severity: AgentChangeSeverity;
  detail: string | null;
  createdAt: Date;
};

export type AgentChangeFilter = {
  kind?: AgentChangeKind;
  severity?: AgentChangeSeverity;
  deviceId?: number;
  days?: number; // ย้อนหลังกี่วัน (ไม่ระบุ = ทั้งหมดที่ยังไม่ถูกลบตาม retention 90 วัน)
};

/** เพดานจำนวนแถวที่ getAgentChanges โหลด — หน้าจอใช้บอกว่าอาจมีรายการเก่ากว่านี้ที่ไม่ได้แสดง */
export const AGENT_CHANGES_LIMIT = 500;

/** สำหรับหน้า "การเปลี่ยนแปลงล่าสุด" ที่รวมทุกเครื่อง — ใช้ filter เดียวกับที่ UI เลือกได้ */
export async function getAgentChanges(filter: AgentChangeFilter = {}): Promise<AgentChangeRow[]> {
  const where: Record<string, unknown> = {};
  if (filter.kind) where.kind = filter.kind;
  if (filter.severity) where.severity = filter.severity;
  if (filter.deviceId) where.deviceId = filter.deviceId;
  if (filter.days) where.createdAt = { gte: new Date(Date.now() - filter.days * 24 * 60 * 60 * 1000) };

  const changes = await prisma.agentDeviceChange.findMany({
    where,
    include: { device: { select: { hostname: true } } },
    orderBy: { createdAt: "desc" },
    take: AGENT_CHANGES_LIMIT,
  });

  return changes.map((c) => ({
    id: c.id,
    deviceId: c.deviceId,
    hostname: c.device.hostname,
    kind: c.kind,
    severity: c.severity,
    detail: c.detail,
    createdAt: c.createdAt,
  }));
}

/** รายชื่อเครื่อง (id+hostname) สำหรับ dropdown filter ในหน้าการเปลี่ยนแปลง */
export async function getAgentDeviceOptions(): Promise<{ id: number; hostname: string }[]> {
  return prisma.agentDevice.findMany({ where: APPROVED_AGENT, select: { id: true, hostname: true }, orderBy: { hostname: "asc" } });
}

export type AgentDeviceDetail = NonNullable<Awaited<ReturnType<typeof getAgentDevice>>>;

export async function getAgentDevice(id: number) {
  const device = await prisma.agentDevice.findFirst({
    where: { id, ...APPROVED_AGENT },
    include: {
      disks: true,
      ramModules: true,
      volumes: { orderBy: { driveLetter: "asc" } },
      patches: { orderBy: { installedOn: "desc" } },
      software: { orderBy: [{ isBlacklisted: "desc" }, { name: "asc" }] },
      flags: { orderBy: { createdAt: "desc" } },
      changes: { orderBy: { createdAt: "desc" }, take: 100 },
      monitors: true,
      localAdmins: { orderBy: { name: "asc" } },
      autostarts: { orderBy: { name: "asc" } },
      gpus: { orderBy: { isPrimary: "desc" } },
      networkAdapters: { orderBy: { isPrimary: "desc" } },
      peripherals: { orderBy: { kind: "asc" } },
      asset: { select: { id: true, assetId: true, deviceName: true } },
    },
  });
  if (!device) return null;
  return { ...device, online: isOnline(device.lastHeartbeatAt) };
}

export type AgentStaleOfflineRow = { id: number; hostname: string; lastHeartbeatAt: Date | null };

/** เครื่องที่ไม่มี heartbeat นานเกิน STALE_OFFLINE_DAYS วัน — สำหรับ alert registry (ต่างจาก isOnline ที่ใช้กับ dashboard สด) */
export async function getStaleOfflineDevices(): Promise<AgentStaleOfflineRow[]> {
  const cutoff = new Date(Date.now() - STALE_OFFLINE_DAYS * 24 * 60 * 60 * 1000);
  return prisma.agentDevice.findMany({
    where: { ...APPROVED_AGENT, OR: [{ lastHeartbeatAt: null }, { lastHeartbeatAt: { lt: cutoff } }] },
    select: { id: true, hostname: true, lastHeartbeatAt: true },
    orderBy: { hostname: "asc" },
  });
}

/** เครื่องขาด heartbeat นานแค่ไหน — 5 ระดับ (online คงเดิม 45 นาที เดียวกับ isOnline ทั่วระบบ)
 * ต้นแบบภาพ dashboard ที่อ้างอิงมามีแค่ online/24-48h/48-72h/>72h — เว้นช่องว่าง 45 นาที-24 ชม.
 * ไม่มีที่ลง เพิ่ม "offline_under_24h" เองเพื่อไม่ให้เครื่องที่เพิ่งออฟไลน์ไม่กี่ชั่วโมงหายไปจากทุก bucket */
export type OfflineTier = "online" | "offline_under_24h" | "offline_24_48h" | "offline_48_72h" | "offline_over_72h";

export function offlineTierOf(lastHeartbeatAt: Date | null): OfflineTier {
  if (isOnline(lastHeartbeatAt)) return "online";
  if (!lastHeartbeatAt) return "offline_over_72h";
  const hours = (Date.now() - lastHeartbeatAt.getTime()) / (60 * 60 * 1000);
  if (hours < 24) return "offline_under_24h";
  if (hours < 48) return "offline_24_48h";
  if (hours < 72) return "offline_48_72h";
  return "offline_over_72h";
}


export type AgentEdrMissingRow = { id: number; hostname: string };

export async function getEdrMissingDevices(): Promise<AgentEdrMissingRow[]> {
  return prisma.agentDevice.findMany({
    where: { edrInstalled: false, ...APPROVED_AGENT },
    select: { id: true, hostname: true },
    orderBy: { hostname: "asc" },
  });
}

export type AgentCriticalChangeRow = { id: number; deviceId: number; hostname: string; detail: string | null; createdAt: Date };

/** สำหรับ alert/digest — ต่างจาก getAgentChanges (หน้าประวัติ 90 วัน) ตรงที่ดูแค่ 24 ชม.ล่าสุด กัน digest ซ้ำเดิมทุกวัน */
export async function getRecentCriticalChanges(): Promise<AgentCriticalChangeRow[]> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await prisma.agentDeviceChange.findMany({
    where: { severity: "critical", createdAt: { gte: since } },
    include: { device: { select: { hostname: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map((r) => ({ id: r.id, deviceId: r.deviceId, hostname: r.device.hostname, detail: r.detail, createdAt: r.createdAt }));
}


// ───────────────────────────── หน้าภาพรวม (/agent-computers) ─────────────────────────────

export type AgentOverviewData = {
  devices: OverviewDevice[];
  thresholds: AgentHealthThresholds;
  currentAgentVersion: string;
  /** เครื่องคอมพิวเตอร์ในทะเบียนที่ยังใช้งาน (ไม่นับ retired/lost) และจำนวนที่มี Agent ผูกอยู่ — นิยามเดียวกับ getRolloutCoverage */
  registryTotal: number;
  registryInstalled: number;
  criticalChangesLast7d: number;
  /** จำนวนเครื่องที่รายงานตัวรายชั่วโมง 72 ชม.ล่าสุด เฉพาะชั่วโมงที่จบแล้ว — startMs คือต้นชั่วโมงของจุดแรก */
  heartbeat: { startMs: number; counts: number[] };
};

/** แถวของเครื่องทุกเครื่องที่รายงานตัว พร้อมผลตัดสินกฎของโดเมนรายเครื่อง — JSON ล้วน ใช้ทั้งหน้าภาพรวมและแท็บรายการเครื่อง */
export async function getAgentOverviewDevices(now: number = Date.now()): Promise<OverviewDevice[]> {
  const HOUR = 60 * 60 * 1000;
  const days = (d: Date | null) => (d ? Math.floor((now - d.getTime()) / (24 * HOUR)) : null);
  const devices = await prisma.agentDevice.findMany({
      where: APPROVED_AGENT,
      select: {
        id: true, hostname: true, ipAddress: true, osName: true, osRelease: true, osGenuine: true, officeGenuine: true, edrInstalled: true,
        lastPatchAt: true, lastHeartbeatAt: true, lastFullScanAt: true, agentVersion: true, assetId: true,
        chassisType: true, ramTotalMb: true, batteryPresent: true, batteryHealthPercent: true,
        asset: { select: { computerSpecs: { select: { deviceType: true } } } },
        _count: { select: { flags: { where: { kind: "blacklisted_software" } } } },
      },
      orderBy: { hostname: "asc" },
    });
  return devices.map((d) => ({
      id: d.id,
      hostname: d.hostname,
      ipAddress: d.ipAddress,
      tier: offlineTierOf(d.lastHeartbeatAt),
      silentMinutes: d.lastHeartbeatAt ? Math.max(0, Math.floor((now - d.lastHeartbeatAt.getTime()) / 60000)) : null,
      osName: d.osName,
      osRelease: d.osRelease,
      eos: osSupportStatus(d.osName, d.osRelease) === "eos",
      osGenuine: d.osGenuine,
      officeGenuine: d.officeGenuine,
      edrInstalled: d.edrInstalled,
      stalePatch: isStalePatch(d.lastPatchAt),
      patchDays: days(d.lastPatchAt),
      blacklistedCount: d._count.flags,
      agentVersion: d.agentVersion,
      agentOutdated: d.agentVersion != null && d.agentVersion !== AGENT_CURRENT_VERSION,
      linked: d.assetId != null,
      deviceType: resolveDeviceType(d.asset?.computerSpecs?.deviceType, d.chassisType),
      ramMb: d.ramTotalMb,
      batteryPresent: d.batteryPresent === true,
      batteryHealth: d.batteryHealthPercent,
      scanDays: days(d.lastFullScanAt),
    }));
}

/**
 * ข้อมูลทั้งหมดของหน้าภาพรวม — อ่านอย่างเดียว · **ค่าที่คืนต้องเป็น JSON ล้วน (ไม่มี Date/Set/Map)**
 * เพราะผู้เรียกครอบด้วย unstable_cache: เวลาทุกตัวแปลงเป็นจำนวนนาที/วัน/มิลลิวินาทีตรงนี้
 * กฎของโดเมนตัดสินที่นี่ที่เดียว (ออนไลน์/ระดับความเงียบ, ค้างแพตช์, หมดการสนับสนุน, Agent เก่า) หน้าจอแค่นับและเรียง
 */
export async function getAgentOverviewData(): Promise<AgentOverviewData> {
  const HOUR = 60 * 60 * 1000;
  const now = Date.now();
  const lastFullHour = Math.floor(now / HOUR) * HOUR - HOUR;
  const startMs = lastFullHour - 71 * HOUR;

  const [devices, setting, criticalChangesLast7d, registryTotal, registryInstalled, buckets] = await Promise.all([
    getAgentOverviewDevices(now),
    prisma.appSetting.findUnique({ where: { key: AGENT_HEALTH_THRESHOLDS_KEY }, select: { value: true } }),
    prisma.agentDeviceChange.count({ where: { severity: "critical", createdAt: { gte: new Date(now - 7 * 24 * HOUR) } } }),
    prisma.asset.count({ where: { category: { code: "01" }, status: { notIn: ["retired", "lost", "transferred"] } } }),
    prisma.asset.count({ where: { category: { code: "01" }, status: { notIn: ["retired", "lost", "transferred"] }, agentDevice: { isNot: null } } }),
    prisma.agentHeartbeatBucket.findMany({
      where: { hourBucket: { gte: new Date(startMs), lte: new Date(lastFullHour) } },
      select: { hourBucket: true, deviceId: true },
    }),
  ]);

  const perHour = new Map<number, Set<number>>();
  for (const b of buckets) {
    const key = b.hourBucket.getTime();
    if (!perHour.has(key)) perHour.set(key, new Set());
    perHour.get(key)!.add(b.deviceId);
  }
  const counts = Array.from({ length: 72 }, (_, i) => perHour.get(startMs + i * HOUR)?.size ?? 0);

  return {
    devices,
    thresholds: parseAgentHealthThresholds(setting?.value ?? null),
    currentAgentVersion: AGENT_CURRENT_VERSION,
    registryTotal,
    registryInstalled,
    criticalChangesLast7d,
    heartbeat: { startMs, counts },
  };
}
