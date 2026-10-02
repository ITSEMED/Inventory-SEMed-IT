import { osSupportStatus } from "@/lib/os-support";
import { prisma } from "@/lib/prisma";
import type { AgentChangeKind, AgentChangeSeverity } from "@prisma/client";
import { isStalePatch } from "@/lib/agent-computers/change-detection";
import { AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { AGENT_HEALTH_THRESHOLDS_KEY, parseAgentHealthThresholds, type AgentHealthThresholds } from "@/lib/agent-computers/health-thresholds";
import { countByDeviceType, resolveDeviceType, type ResolvedDeviceType } from "@/lib/agent-computers/device-type";

/** ~2x heartbeat cadence (20-30 min) — code constant, not a DB column, so it can be tuned freely. */
export const ONLINE_THRESHOLD_MINUTES = 45;

/** ไม่มี heartbeat นานเกินนี้ถือว่า "หายไปนาน" (ต่างจาก offline ปกติที่ปิดเครื่องพักเดียว) — ใช้กับ alert/digest เท่านั้น */
export const STALE_OFFLINE_DAYS = 3;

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

export async function getAgentDevices(): Promise<AgentDeviceRow[]> {
  const devices = await prisma.agentDevice.findMany({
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

export type AgentOverviewStats = {
  total: number;
  online: number;
  offline: number;
  edrMissing: number;
  blacklistedSoftwareCount: number;
  licenseNotGenuineCount: number;
  stalePatchCount: number;
  criticalChangesLast7d: number;
  agentOutdatedCount: number;
};

/** สำหรับการ์ด "ต้องดำเนินการ" บนหน้าภาพรวม */
export async function getAgentOverviewStats(): Promise<AgentOverviewStats> {
  const [devices, blacklistedSoftwareCount, criticalChangesLast7d] = await Promise.all([
    prisma.agentDevice.findMany({
      select: { lastHeartbeatAt: true, edrInstalled: true, osGenuine: true, officeGenuine: true, lastPatchAt: true, agentVersion: true },
    }),
    prisma.agentDeviceFlag.count({ where: { kind: "blacklisted_software" } }),
    prisma.agentDeviceChange.count({
      where: { severity: "critical", createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
  ]);

  const online = devices.filter((d) => isOnline(d.lastHeartbeatAt)).length;
  return {
    total: devices.length,
    online,
    offline: devices.length - online,
    edrMissing: devices.filter((d) => !d.edrInstalled).length,
    blacklistedSoftwareCount,
    licenseNotGenuineCount: devices.filter((d) => d.osGenuine === false || d.officeGenuine === false).length,
    stalePatchCount: devices.filter((d) => isStalePatch(d.lastPatchAt)).length,
    criticalChangesLast7d,
    agentOutdatedCount: devices.filter((d) => d.agentVersion != null && d.agentVersion !== AGENT_CURRENT_VERSION).length,
  };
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
    where: { category: { code: "01" }, status: { notIn: ["retired", "lost"] } },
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

export type HeartbeatHourPoint = { hour: Date; count: number };

/** จุดข้อมูลสำหรับกราฟ "เครื่องออนไลน์ย้อนหลัง 72 ชม." — เติมชั่วโมงที่ไม่มีข้อมูลเป็น 0 */
export async function getHeartbeatSeries72h(): Promise<HeartbeatHourPoint[]> {
  const since = new Date(Date.now() - 72 * 60 * 60 * 1000);
  const buckets = await prisma.agentHeartbeatBucket.findMany({
    where: { hourBucket: { gte: since } },
    select: { hourBucket: true, deviceId: true },
  });

  const countByHour = new Map<number, Set<number>>();
  for (const b of buckets) {
    const key = b.hourBucket.getTime();
    if (!countByHour.has(key)) countByHour.set(key, new Set());
    countByHour.get(key)!.add(b.deviceId);
  }

  const now = new Date();
  now.setMinutes(0, 0, 0);
  const points: HeartbeatHourPoint[] = [];
  for (let i = 71; i >= 0; i--) {
    const hour = new Date(now.getTime() - i * 60 * 60 * 1000);
    points.push({ hour, count: countByHour.get(hour.getTime())?.size ?? 0 });
  }
  return points;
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
    take: 500,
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
  return prisma.agentDevice.findMany({ select: { id: true, hostname: true }, orderBy: { hostname: "asc" } });
}

export type AgentDeviceDetail = NonNullable<Awaited<ReturnType<typeof getAgentDevice>>>;

export async function getAgentDevice(id: number) {
  const device = await prisma.agentDevice.findUnique({
    where: { id },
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
    where: { OR: [{ lastHeartbeatAt: null }, { lastHeartbeatAt: { lt: cutoff } }] },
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

export type FleetDeviceRef = { id: number; hostname: string };

export type WindowsVersionGroup = {
  /** เดียวกับ AgentDevice.osName เป๊ะ (เช่น "Microsoft Windows 11 Pro") — ไม่ parse/ย่อ เพราะข้อมูลสะอาดพอกลุ่มตรงๆ ได้ */
  osName: string;
  count: number;
  online: number;
  offline: number;
  /** จำนวนเครื่องในกลุ่มที่หมดการสนับสนุน (ดู os-support.ts) */
  eosCount: number;
  devices: FleetDeviceRef[];
};

export type AgentFleetSummary = {
  total: number;
  manufacturerCount: number;
  modelCount: number;
  /** firstSeenAt ภายใน 48 ชม.ที่ผ่านมา */
  newIn48h: number;
  offlineTierCounts: Record<OfflineTier, number>;
  /** รายชื่อเครื่องต่อระดับ — ใช้เปิด popup ดูรายละเอียดตอนกดการ์ดสถานะ (เดียวกับที่ Windows version ทำ) */
  offlineTierDevices: Record<OfflineTier, FleetDeviceRef[]>;
  /** ไม่มี osName เลย (ยังไม่เคย full scan สำเร็จ) แยกไว้ต่างหาก ไม่ปนกับกลุ่ม Windows จริง */
  unknownOsCount: number;
  windowsVersions: WindowsVersionGroup[];
};

/** สรุปฝูงเครื่องสำหรับหน้าภาพรวม — Windows version breakdown + ระดับความเงียบ (ดู offlineTierOf)
 * ยี่ห้อ/รุ่นเป็นแค่ตัวเลขสรุป (นับ distinct) ไม่ทำ breakdown ราย item ตามที่ตกลงกันไว้ */
export async function getAgentFleetSummary(): Promise<AgentFleetSummary> {
  const devices = await prisma.agentDevice.findMany({
    select: { id: true, hostname: true, manufacturer: true, model: true, osName: true, osRelease: true, lastHeartbeatAt: true, firstSeenAt: true },
  });

  const offlineTierCounts: Record<OfflineTier, number> = {
    online: 0, offline_under_24h: 0, offline_24_48h: 0, offline_48_72h: 0, offline_over_72h: 0,
  };
  const offlineTierDevices: Record<OfflineTier, FleetDeviceRef[]> = {
    online: [], offline_under_24h: [], offline_24_48h: [], offline_48_72h: [], offline_over_72h: [],
  };
  const manufacturers = new Set<string>();
  const models = new Set<string>();
  const groups = new Map<string, WindowsVersionGroup>();
  let unknownOsCount = 0;
  const newIn48hCutoff = Date.now() - 48 * 60 * 60 * 1000;
  let newIn48h = 0;

  for (const d of devices) {
    const tier = offlineTierOf(d.lastHeartbeatAt);
    offlineTierCounts[tier]++;
    offlineTierDevices[tier].push({ id: d.id, hostname: d.hostname });
    if (d.manufacturer) manufacturers.add(d.manufacturer.trim());
    if (d.model) models.add(d.model.trim());
    if (d.firstSeenAt && d.firstSeenAt.getTime() >= newIn48hCutoff) newIn48h++;

    if (!d.osName) { unknownOsCount++; continue; }
    const online = tier === "online";
    const g = groups.get(d.osName) ?? { osName: d.osName, count: 0, online: 0, offline: 0, eosCount: 0, devices: [] };
    g.count++;
    if (osSupportStatus(d.osName, d.osRelease) === "eos") g.eosCount++;
    if (online) g.online++; else g.offline++;
    g.devices.push({ id: d.id, hostname: d.hostname });
    groups.set(d.osName, g);
  }

  return {
    total: devices.length,
    manufacturerCount: manufacturers.size,
    modelCount: models.size,
    newIn48h,
    offlineTierCounts,
    offlineTierDevices,
    unknownOsCount,
    windowsVersions: Array.from(groups.values()).sort((a, b) => b.count - a.count),
  };
}

export type AgentEdrMissingRow = { id: number; hostname: string };

export async function getEdrMissingDevices(): Promise<AgentEdrMissingRow[]> {
  return prisma.agentDevice.findMany({
    where: { edrInstalled: false },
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

// ───────────────────────────── สุขภาพฮาร์ดแวร์ (การ์ดบนหน้าภาพรวม) ─────────────────────────────

/** ข้อมูลเก่ากว่านี้ยัง **นับเข้าการ์ดตามปกติ** แค่ติดป้ายเตือนในรายชื่อ — RAM/สุขภาพแบตเป็นข้อเท็จจริง
 *  เชิงฮาร์ดแวร์ที่เปลี่ยนช้ามาก การซ่อนเครื่องที่เงียบนานคือการซ่อนกลุ่มเสี่ยงที่สุดทิ้ง (ต่างจาก
 *  STALE_OFFLINE_DAYS ที่เป็นเกณฑ์ "ควรปลุกคนไหม" และ PM auto-check ที่เอาไปติ๊กใบงานแทนคนจริงๆ) */
export const HARDWARE_STALE_WARN_DAYS = 7;

export type HardwareHealthDevice = {
  id: number;
  hostname: string;
  deviceType: ResolvedDeviceType;
  /** % สุขภาพแบต หรือ RAM รวม (MB) แล้วแต่การ์ด */
  value: number;
  /** จำนวนวันตั้งแต่ full scan ล่าสุด — คำนวณเป็น "ตัวเลข" ตรงนี้เสมอ ห้ามส่ง Date ดิบออกไป
   *  เพราะผู้เรียกครอบด้วย unstable_cache ซึ่งแปลง Date เป็น string เงียบๆ ตอน cache hit
   *  null = สดพอ (ไม่ถึง HARDWARE_STALE_WARN_DAYS) หรือไม่เคยสแกนเต็มเลย */
  staleDays: number | null;
  /** ยังไม่เคย full scan สำเร็จสักครั้ง — ต่างจาก staleDays=null ที่แปลว่าข้อมูลสด */
  neverScanned: boolean;
};

export type HardwareHealthGroup = {
  count: number;
  byType: { type: ResolvedDeviceType; label: string; count: number }[];
  devices: HardwareHealthDevice[];
};

export type AgentHardwareHealth = {
  thresholds: AgentHealthThresholds;
  battery: HardwareHealthGroup & {
    /** มีแบตจริงแต่อ่านสุขภาพไม่ได้ (Unreadable Battery Health ใน CONTEXT.md) — ไม่นับเข้า count
     *  และไม่นับเป็น "ปกติ" ด้วย แสดงแยกเสมอ ไม่งั้นยอดรวมจะถูกอ่านผิดว่าสำรวจครบทั้งฝูงแล้ว */
    unreadableCount: number;
    /** เครื่องที่รายงานว่ามีแบตทั้งหมด (ตัวหารของ "รู้ผลกี่เครื่องจากกี่เครื่อง") */
    withBatteryCount: number;
  };
  ram: HardwareHealthGroup;
};

/** การ์ด "สุขภาพฮาร์ดแวร์" บนหน้าภาพรวม — อ่านอย่างเดียว ไม่เขียนอะไรกลับ ไม่ติ๊ก checklist ให้ใคร */
export async function getAgentHardwareHealth(): Promise<AgentHardwareHealth> {
  const [devices, setting] = await Promise.all([
    prisma.agentDevice.findMany({
      select: {
        id: true,
        hostname: true,
        chassisType: true,
        ramTotalMb: true,
        batteryPresent: true,
        batteryHealthPercent: true,
        lastFullScanAt: true,
        asset: { select: { computerSpecs: { select: { deviceType: true } } } },
      },
      orderBy: { hostname: "asc" },
    }),
    prisma.appSetting.findUnique({ where: { key: AGENT_HEALTH_THRESHOLDS_KEY }, select: { value: true } }),
  ]);

  const thresholds = parseAgentHealthThresholds(setting?.value ?? null);
  const now = Date.now();

  const batteryDevices: HardwareHealthDevice[] = [];
  const ramDevices: HardwareHealthDevice[] = [];
  let unreadableCount = 0;
  let withBatteryCount = 0;

  for (const d of devices) {
    const deviceType = resolveDeviceType(d.asset?.computerSpecs?.deviceType, d.chassisType);
    const ageDays = d.lastFullScanAt ? Math.floor((now - d.lastFullScanAt.getTime()) / (24 * 60 * 60 * 1000)) : null;
    const base = {
      id: d.id,
      hostname: d.hostname,
      deviceType,
      staleDays: ageDays != null && ageDays >= HARDWARE_STALE_WARN_DAYS ? ageDays : null,
      neverScanned: d.lastFullScanAt == null,
    };

    if (d.batteryPresent) {
      withBatteryCount++;
      if (d.batteryHealthPercent == null) unreadableCount++;
      else if (d.batteryHealthPercent < thresholds.batteryHealthMinPercent) batteryDevices.push({ ...base, value: d.batteryHealthPercent });
    }

    // ไม่กรองประเภทเครื่องโดยเจตนา — RAM ต่ำกว่าเกณฑ์เป็นปัญหาไม่ว่าเครื่องแบบไหน และการกรองด้วย
    // chassisType จะทำให้ AIO/Mini PC หลุดหายเงียบๆ (ดู device-type.ts) ประเภทใช้แยกถังนับเท่านั้น
    if (d.ramTotalMb != null && d.ramTotalMb < thresholds.ramMinMb) ramDevices.push({ ...base, value: d.ramTotalMb });
  }

  // แย่ที่สุดขึ้นก่อนเสมอ (% น้อยสุด / RAM น้อยสุด) แล้วค่อยเรียงชื่อกันลำดับสลับไปมาเวลาค่าเท่ากัน
  const worstFirst = (a: HardwareHealthDevice, b: HardwareHealthDevice) => a.value - b.value || a.hostname.localeCompare(b.hostname);
  batteryDevices.sort(worstFirst);
  ramDevices.sort(worstFirst);

  return {
    thresholds,
    battery: {
      count: batteryDevices.length,
      byType: countByDeviceType(batteryDevices.map((d) => d.deviceType)),
      devices: batteryDevices,
      unreadableCount,
      withBatteryCount,
    },
    ram: {
      count: ramDevices.length,
      byType: countByDeviceType(ramDevices.map((d) => d.deviceType)),
      devices: ramDevices,
    },
  };
}
