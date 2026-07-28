import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { matchBlacklist, matchEdr } from "@/lib/agent-computers/matching";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";

export const runtime = "nodejs";
export const maxDuration = 30;

type FullScanBody = {
  deviceUid?: string;
  hostname?: string;
  ipAddress?: string;
  agentVersion?: string;
  os?: {
    name?: string;
    build?: string;
    genuine?: boolean;
    licenseChannel?: string;
    partialKey?: string;
  };
  cpuModel?: string;
  ramTotalMb?: number;
  disks?: { model?: string; sizeGb?: number; mediaType?: string }[];
  ramModules?: { slot?: string; capacityMb?: number; speedMhz?: number; manufacturer?: string }[];
  software?: { name?: string; version?: string; publisher?: string; installDate?: string }[];
};

/**
 * รับผลสแกนเต็มรูปแบบจาก Agent Computers — วันละ 1 ครั้งต่อเครื่อง.
 * แทนที่ snapshot เดิมทั้งหมด (disks/ramModules/software/flags) — ไม่เก็บ history.
 * Fail-closed ด้วย AGENT_REPORT_SECRET เหมือน heartbeat/cron/notify.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.AGENT_REPORT_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: FullScanBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid json" }, { status: 400 });
  }

  // clamp ทุกค่าที่มาจาก agent ก่อนแตะ DB — ความยาวมาจากผู้ผลิตฮาร์ดแวร์ เราคุมไม่ได้ (ดู limits.ts)
  const deviceUid = clamp(body.deviceUid, L.deviceUid);
  const hostname = clamp(body.hostname, L.hostname);
  if (!deviceUid || !hostname) {
    return NextResponse.json({ success: false, error: "deviceUid and hostname are required" }, { status: 400 });
  }

  const disks = body.disks ?? [];
  const ramModules = body.ramModules ?? [];
  const software = body.software ?? [];

  try {
    const [blacklistEntries, edrNames] = await Promise.all([
      prisma.softwareBlacklistEntry.findMany({ where: { isActive: true }, select: { keyword: true } }),
      prisma.edrProductName.findMany({ where: { isActive: true }, select: { keyword: true } }),
    ]);

    const softwareNames = software.map((s) => s.name ?? "").filter(Boolean);
    const blacklistMatches = matchBlacklist(
      softwareNames,
      blacklistEntries.map((e) => e.keyword)
    );
    const matchedEdrSoftware = matchEdr(
      softwareNames,
      edrNames.map((e) => e.keyword)
    );
    const edrInstalled = matchedEdrSoftware != null;

    const flaggedSoftwareCount = blacklistMatches.size;
    const flaggedCount = flaggedSoftwareCount + (edrInstalled ? 0 : 1);

    const scalars = {
      hostname,
      ipAddress: clamp(body.ipAddress, L.ipAddress),
      agentVersion: clamp(body.agentVersion, L.agentVersion),
      osName: clamp(body.os?.name, L.osName),
      osBuild: clamp(body.os?.build, L.osBuild),
      osGenuine: body.os?.genuine ?? null,
      osLicenseChannel: clamp(body.os?.licenseChannel, L.osLicenseChannel),
      osPartialKey: clamp(body.os?.partialKey, L.osPartialKey),
      cpuModel: clamp(body.cpuModel, L.cpuModel),
      ramTotalMb: body.ramTotalMb ?? null,
      edrInstalled,
      edrProductName: clamp(matchedEdrSoftware, L.edrProductName),
      lastFullScanAt: new Date(),
      lastHeartbeatAt: new Date(),
    };

    await prisma.$transaction(async (tx) => {
      const device = await tx.agentDevice.upsert({
        where: { deviceUid },
        update: scalars,
        create: { deviceUid, ...scalars },
      });

      await tx.agentDeviceDisk.deleteMany({ where: { deviceId: device.id } });
      if (disks.length > 0) {
        await tx.agentDeviceDisk.createMany({
          data: disks.map((d) => ({
            deviceId: device.id,
            model: clamp(d.model, L.diskModel),
            sizeGb: d.sizeGb ?? null,
            mediaType: clamp(d.mediaType, L.diskMediaType),
          })),
        });
      }

      await tx.agentDeviceRamModule.deleteMany({ where: { deviceId: device.id } });
      if (ramModules.length > 0) {
        await tx.agentDeviceRamModule.createMany({
          data: ramModules.map((r) => ({
            deviceId: device.id,
            slot: clamp(r.slot, L.ramSlot),
            capacityMb: r.capacityMb ?? null,
            speedMhz: r.speedMhz ?? null,
            manufacturer: clamp(r.manufacturer, L.ramManufacturer),
          })),
        });
      }

      await tx.agentDeviceSoftware.deleteMany({ where: { deviceId: device.id } });
      if (software.length > 0) {
        await tx.agentDeviceSoftware.createMany({
          data: software
            .filter((s) => s.name)
            .map((s) => ({
              deviceId: device.id,
              name: clamp(s.name, L.softwareName) as string,
              version: clamp(s.version, L.softwareVersion),
              publisher: clamp(s.publisher, L.softwarePublisher),
              installDate: clamp(s.installDate, L.softwareInstallDate),
              isBlacklisted: blacklistMatches.has(s.name as string),
              matchedTerm: blacklistMatches.get(s.name as string) ?? null,
            })),
        });
      }

      await tx.agentDeviceFlag.deleteMany({ where: { deviceId: device.id } });
      const flagRows: { deviceId: number; kind: "blacklisted_software" | "edr_missing"; detail: string | null }[] = [];
      for (const [name, keyword] of blacklistMatches) {
        flagRows.push({
          deviceId: device.id,
          kind: "blacklisted_software",
          detail: clamp(`${name} (matched: ${keyword})`, L.flagDetail),
        });
      }
      if (!edrInstalled) {
        flagRows.push({ deviceId: device.id, kind: "edr_missing", detail: null });
      }
      if (flagRows.length > 0) {
        await tx.agentDeviceFlag.createMany({ data: flagRows });
      }
    });

    return NextResponse.json({ success: true, flaggedCount });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "full-scan failed" },
      { status: 500 }
    );
  }
}
