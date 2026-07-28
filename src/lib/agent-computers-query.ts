import { prisma } from "@/lib/prisma";

/** ~2x heartbeat cadence (20-30 min) — code constant, not a DB column, so it can be tuned freely. */
export const ONLINE_THRESHOLD_MINUTES = 45;

export type AgentDeviceRow = {
  id: number;
  deviceUid: string;
  hostname: string;
  ipAddress: string | null;
  osName: string | null;
  osGenuine: boolean | null;
  edrInstalled: boolean;
  online: boolean;
  lastHeartbeatAt: Date | null;
  lastFullScanAt: Date | null;
  flagCount: number;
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
      osName: true,
      osGenuine: true,
      edrInstalled: true,
      lastHeartbeatAt: true,
      lastFullScanAt: true,
      _count: { select: { flags: true } },
    },
    orderBy: { hostname: "asc" },
  });

  return devices.map((d) => ({
    id: d.id,
    deviceUid: d.deviceUid,
    hostname: d.hostname,
    ipAddress: d.ipAddress,
    osName: d.osName,
    osGenuine: d.osGenuine,
    edrInstalled: d.edrInstalled,
    online: isOnline(d.lastHeartbeatAt),
    lastHeartbeatAt: d.lastHeartbeatAt,
    lastFullScanAt: d.lastFullScanAt,
    flagCount: d._count.flags,
  }));
}

export async function getAgentDevice(id: number) {
  const device = await prisma.agentDevice.findUnique({
    where: { id },
    include: {
      disks: true,
      ramModules: true,
      software: { orderBy: [{ isBlacklisted: "desc" }, { name: "asc" }] },
      flags: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!device) return null;
  return { ...device, online: isOnline(device.lastHeartbeatAt) };
}
