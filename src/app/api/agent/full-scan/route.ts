import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { matchBlacklist, matchEdr } from "@/lib/agent-computers/matching";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { detectChanges, isStalePatch, type PrevSnapshot } from "@/lib/agent-computers/change-detection";
import { verifyAgentSecret, isAgentRateLimited } from "@/lib/agent-computers/auth";

export const runtime = "nodejs";
export const maxDuration = 30;

type FullScanBody = {
  deviceUid?: string;
  hostname?: string;
  ipAddress?: string;
  agentVersion?: string;
  system?: {
    manufacturer?: string;
    model?: string;
    serialNo?: string;
    baseboard?: string;
    baseboardSerial?: string;
    biosVersion?: string;
    biosDate?: string;
  };
  os?: {
    name?: string;
    build?: string;
    ubr?: number;
    release?: string;
    installedAt?: string;
    genuine?: boolean;
    licenseChannel?: string;
    partialKey?: string;
  };
  office?: { name?: string; genuine?: boolean; channel?: string; partialKey?: string } | null;
  cpu?: { model?: string; cores?: number; threads?: number; clockMhz?: number; socket?: string; l3CacheKb?: number };
  gpuName?: string;
  gpuBrand?: string;
  ramTotalMb?: number;
  ramSlotsUsed?: number;
  disks?: { model?: string; serialNo?: string; sizeGb?: number; mediaType?: string; interfaceType?: string; firmware?: string; healthStatus?: string }[];
  ramModules?: { slot?: string; capacityMb?: number; speedMhz?: number; manufacturer?: string; partNumber?: string; serialNo?: string }[];
  volumes?: { driveLetter?: string; sizeGb?: number; freeGb?: number; fileSystem?: string }[];
  patches?: { kb?: string; description?: string; installedOn?: string }[];
  lastPatchKb?: string;
  lastPatchAt?: string;
  software?: { name?: string; version?: string; publisher?: string; installDate?: string }[];
  chassisType?: string;
  batteryPresent?: boolean;
  batteryHealthPercent?: number;
  macAddress?: string;
  netSpeedMbps?: number;
  dhcpEnabled?: boolean;
  tpmPresent?: boolean;
  tpmVersion?: string;
  tpmEnabled?: boolean;
  secureBootEnabled?: boolean | null;
  bitlockerStatus?: string | null;
  defenderEnabled?: boolean | null;
  defenderUpToDate?: boolean | null;
  firewallEnabled?: boolean | null;
  lastBootAt?: string;
  pendingReboot?: boolean | null;
  monitors?: { manufacturer?: string; model?: string; serialNo?: string }[];
  localAdmins?: { name?: string; source?: string }[];
  autostarts?: { name?: string; command?: string; location?: string }[];
};

function toDate(v: string | undefined | null): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * รับผลสแกนเต็มรูปแบบจาก Agent Computers — วันละ 1 ครั้งต่อเครื่อง.
 * แทนที่ snapshot เดิมทั้งหมด (disks/ramModules/volumes/patches/software/flags) — ไม่เก็บ history ของ snapshot เอง
 * แต่จะเทียบกับ snapshot ก่อนหน้าและบันทึกเป็น AgentDeviceChange เฉพาะจุดที่ต่างจริง (ดู change-detection.ts)
 * Fail-closed ด้วย AGENT_REPORT_SECRET เหมือน heartbeat/cron/notify.
 */
export async function POST(request: NextRequest) {
  if (!verifyAgentSecret(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (isAgentRateLimited(request)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429 });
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
  const volumes = body.volumes ?? [];
  const patches = body.patches ?? [];
  const software = body.software ?? [];
  const monitors = body.monitors ?? [];
  const localAdmins = body.localAdmins ?? [];
  const autostarts = body.autostarts ?? [];

  try {
    const [blacklistEntries, edrNames, existing] = await Promise.all([
      prisma.softwareBlacklistEntry.findMany({ where: { isActive: true }, select: { keyword: true } }),
      prisma.edrProductName.findMany({ where: { isActive: true }, select: { keyword: true } }),
      prisma.agentDevice.findUnique({
        where: { deviceUid },
        select: {
          id: true,
          osRelease: true,
          osGenuine: true,
          osLicenseChannel: true,
          officeGenuine: true,
          officeChannel: true,
          lastPatchKb: true,
          edrInstalled: true,
          serialNo: true,
          baseboardSerial: true,
          secureBootEnabled: true,
          bitlockerStatus: true,
          disks: { select: { serialNo: true } },
          ramModules: { select: { serialNo: true } },
          software: { select: { name: true } },
          localAdmins: { select: { name: true } },
        },
      }),
    ]);

    // clamp() ทุกชื่อโปรแกรมไว้ก่อนตั้งแต่ตรงนี้ที่เดียว (ไม่ใช่ค่อยไป clamp ตอน insert) — เพราะโปรแกรม
    // เดียวกันต้องเทียบเท่ากันทั้งฝั่ง "เก็บลง DB" และ "เทียบกับ snapshot เดิมที่ดึงมาจาก DB" (ซึ่งผ่าน
    // clamp มาแล้วตอนบันทึกครั้งก่อน) ถ้าไม่ trim ให้ตรงกันตั้งแต่แรก ชื่อที่มี trailing space จาก registry
    // (เจอจริง เช่น "Microsoft SQL Server 2008 Setup Support Files ") จะโดนตัดสินว่า "ถอนแล้วลงใหม่" ทุกรอบสแกน
    const clampedSoftware = software
      .filter((s) => s.name)
      .map((s) => ({
        name: clamp(s.name, L.softwareName) as string,
        version: clamp(s.version, L.softwareVersion),
        publisher: clamp(s.publisher, L.softwarePublisher),
        installDate: clamp(s.installDate, L.softwareInstallDate),
      }));
    const softwareNames = clampedSoftware.map((s) => s.name);
    const blacklistMatches = matchBlacklist(
      softwareNames,
      blacklistEntries.map((e) => e.keyword)
    );
    const matchedEdrSoftware = matchEdr(
      softwareNames,
      edrNames.map((e) => e.keyword)
    );
    const edrInstalled = matchedEdrSoftware != null;

    const lastPatchAt = toDate(body.lastPatchAt);
    const stalePatch = isStalePatch(lastPatchAt);

    const scalars = {
      hostname,
      ipAddress: clamp(body.ipAddress, L.ipAddress),
      agentVersion: clamp(body.agentVersion, L.agentVersion),
      manufacturer: clamp(body.system?.manufacturer, L.manufacturer),
      model: clamp(body.system?.model, L.model),
      // เครื่องประกอบเอง/บอร์ดขายปลีกจำนวนมากไม่มี serial จาก BIOS มาแต่ต้น - ถ้าผู้ใช้กรอกเองไว้
      // (ผ่านฟอร์มแก้ไข) แล้ว agent สแกนใหม่ได้ null อีก ต้องไม่เขียนทับค่าที่กรอกเองทิ้ง
      serialNo: clamp(body.system?.serialNo, L.serialNo) ?? existing?.serialNo ?? null,
      baseboard: clamp(body.system?.baseboard, L.baseboard),
      baseboardSerial: clamp(body.system?.baseboardSerial, L.baseboardSerial) ?? existing?.baseboardSerial ?? null,
      biosVersion: clamp(body.system?.biosVersion, L.biosVersion),
      biosDate: toDate(body.system?.biosDate),
      osName: clamp(body.os?.name, L.osName),
      osBuild: clamp(body.os?.build, L.osBuild),
      osUbr: body.os?.ubr ?? null,
      osRelease: clamp(body.os?.release, L.osRelease),
      osInstalledAt: toDate(body.os?.installedAt),
      osGenuine: body.os?.genuine ?? null,
      osLicenseChannel: clamp(body.os?.licenseChannel, L.osLicenseChannel),
      osPartialKey: clamp(body.os?.partialKey, L.osPartialKey),
      officeName: clamp(body.office?.name, L.officeName),
      officeGenuine: body.office?.genuine ?? null,
      officeChannel: clamp(body.office?.channel, L.officeChannel),
      officePartialKey: clamp(body.office?.partialKey, L.officePartialKey),
      cpuModel: clamp(body.cpu?.model, L.cpuModel),
      cpuCores: body.cpu?.cores ?? null,
      cpuThreads: body.cpu?.threads ?? null,
      cpuClockMhz: body.cpu?.clockMhz ?? null,
      cpuSocket: clamp(body.cpu?.socket, L.cpuSocket),
      cpuL3CacheKb: body.cpu?.l3CacheKb ?? null,
      gpuName: clamp(body.gpuName, L.gpuName),
      gpuBrand: clamp(body.gpuBrand, L.gpuBrand),
      ramTotalMb: body.ramTotalMb ?? null,
      ramSlotsUsed: body.ramSlotsUsed ?? null,
      lastPatchKb: clamp(body.lastPatchKb, L.lastPatchKb),
      lastPatchAt,
      edrInstalled,
      edrProductName: clamp(matchedEdrSoftware, L.edrProductName),
      chassisType: clamp(body.chassisType, L.chassisType),
      batteryPresent: body.batteryPresent ?? null,
      batteryHealthPercent: body.batteryHealthPercent ?? null,
      macAddress: clamp(body.macAddress, L.macAddress),
      netSpeedMbps: body.netSpeedMbps ?? null,
      dhcpEnabled: body.dhcpEnabled ?? null,
      tpmPresent: body.tpmPresent ?? null,
      tpmVersion: clamp(body.tpmVersion, L.tpmVersion),
      tpmEnabled: body.tpmEnabled ?? null,
      secureBootEnabled: body.secureBootEnabled ?? null,
      bitlockerStatus: clamp(body.bitlockerStatus, L.bitlockerStatus),
      defenderEnabled: body.defenderEnabled ?? null,
      defenderUpToDate: body.defenderUpToDate ?? null,
      firewallEnabled: body.firewallEnabled ?? null,
      lastBootAt: toDate(body.lastBootAt),
      pendingReboot: body.pendingReboot ?? null,
      lastFullScanAt: new Date(),
      lastHeartbeatAt: new Date(),
    };

    // เทียบกับ snapshot เดิม (ก่อนเขียนทับ) -> สร้าง AgentDeviceChange เฉพาะจุดที่ต่างจริง
    const prevSnapshot: PrevSnapshot | null = existing
      ? {
          osRelease: existing.osRelease,
          osGenuine: existing.osGenuine,
          osLicenseChannel: existing.osLicenseChannel,
          officeGenuine: existing.officeGenuine,
          officeChannel: existing.officeChannel,
          lastPatchKb: existing.lastPatchKb,
          edrInstalled: existing.edrInstalled,
          diskSerials: existing.disks.map((d) => d.serialNo).filter((s): s is string => !!s),
          ramSerials: existing.ramModules.map((r) => r.serialNo).filter((s): s is string => !!s),
          softwareNames: existing.software.map((s) => s.name),
          secureBootEnabled: existing.secureBootEnabled,
          bitlockerStatus: existing.bitlockerStatus,
          localAdminNames: existing.localAdmins.map((a) => a.name),
        }
      : null;
    const clampedLocalAdminNames = localAdmins
      .map((a) => clamp(a.name, L.localAdminName))
      .filter((n): n is string => !!n);
    const changes = detectChanges(prevSnapshot, {
      osRelease: scalars.osRelease,
      osGenuine: scalars.osGenuine,
      osLicenseChannel: scalars.osLicenseChannel,
      officeGenuine: scalars.officeGenuine,
      officeChannel: scalars.officeChannel,
      lastPatchKb: scalars.lastPatchKb,
      edrInstalled: scalars.edrInstalled,
      diskSerials: disks.map((d) => d.serialNo).filter((s): s is string => !!s),
      ramSerials: ramModules.map((r) => r.serialNo).filter((s): s is string => !!s),
      softwareNames,
      secureBootEnabled: scalars.secureBootEnabled,
      bitlockerStatus: scalars.bitlockerStatus,
      localAdminNames: clampedLocalAdminNames,
    });

    const hourBucket = new Date();
    hourBucket.setMinutes(0, 0, 0);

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
            serialNo: clamp(d.serialNo, L.diskSerialNo),
            sizeGb: d.sizeGb ?? null,
            mediaType: clamp(d.mediaType, L.diskMediaType),
            interfaceType: clamp(d.interfaceType, L.diskInterfaceType),
            firmware: clamp(d.firmware, L.diskFirmware),
            healthStatus: clamp(d.healthStatus, L.diskHealthStatus),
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
            partNumber: clamp(r.partNumber, L.ramPartNumber),
            serialNo: clamp(r.serialNo, L.ramSerialNo),
          })),
        });
      }

      await tx.agentDeviceVolume.deleteMany({ where: { deviceId: device.id } });
      if (volumes.length > 0) {
        await tx.agentDeviceVolume.createMany({
          data: volumes
            .filter((v) => v.driveLetter)
            .map((v) => ({
              deviceId: device.id,
              driveLetter: clamp(v.driveLetter, L.volumeDriveLetter) as string,
              sizeGb: v.sizeGb ?? null,
              freeGb: v.freeGb ?? null,
              fileSystem: clamp(v.fileSystem, L.volumeFileSystem),
            })),
        });
      }

      await tx.agentDevicePatch.deleteMany({ where: { deviceId: device.id } });
      if (patches.length > 0) {
        await tx.agentDevicePatch.createMany({
          data: patches
            .filter((p) => p.kb)
            .map((p) => ({
              deviceId: device.id,
              kb: clamp(p.kb, L.patchKb) as string,
              description: clamp(p.description, L.patchDescription),
              installedOn: toDate(p.installedOn),
            })),
        });
      }

      await tx.agentDeviceSoftware.deleteMany({ where: { deviceId: device.id } });
      if (clampedSoftware.length > 0) {
        await tx.agentDeviceSoftware.createMany({
          data: clampedSoftware.map((s) => ({
            deviceId: device.id,
            name: s.name,
            version: s.version,
            publisher: s.publisher,
            installDate: s.installDate,
            isBlacklisted: blacklistMatches.has(s.name),
            matchedTerm: blacklistMatches.get(s.name) ?? null,
          })),
        });
      }

      await tx.agentDeviceMonitor.deleteMany({ where: { deviceId: device.id } });
      if (monitors.length > 0) {
        await tx.agentDeviceMonitor.createMany({
          data: monitors.map((m) => ({
            deviceId: device.id,
            manufacturer: clamp(m.manufacturer, L.monitorManufacturer),
            model: clamp(m.model, L.monitorModel),
            serialNo: clamp(m.serialNo, L.monitorSerialNo),
          })),
        });
      }

      await tx.agentDeviceLocalAdmin.deleteMany({ where: { deviceId: device.id } });
      if (localAdmins.length > 0) {
        await tx.agentDeviceLocalAdmin.createMany({
          data: localAdmins
            .filter((a) => a.name)
            .map((a) => ({
              deviceId: device.id,
              name: clamp(a.name, L.localAdminName) as string,
              source: clamp(a.source, L.localAdminSource),
            })),
        });
      }

      await tx.agentDeviceAutostart.deleteMany({ where: { deviceId: device.id } });
      if (autostarts.length > 0) {
        await tx.agentDeviceAutostart.createMany({
          data: autostarts.map((a) => ({
            deviceId: device.id,
            name: clamp(a.name, L.autostartName),
            command: clamp(a.command, L.autostartCommand),
            location: clamp(a.location, L.autostartLocation),
          })),
        });
      }

      await tx.agentDeviceFlag.deleteMany({ where: { deviceId: device.id } });
      const flagRows: { deviceId: number; kind: "blacklisted_software" | "edr_missing" | "stale_patch"; detail: string | null }[] = [];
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
      if (stalePatch && lastPatchAt) {
        flagRows.push({ deviceId: device.id, kind: "stale_patch", detail: clamp(`แพตช์ล่าสุด ${lastPatchAt.toISOString().slice(0, 10)}`, L.flagDetail) });
      }
      if (flagRows.length > 0) {
        await tx.agentDeviceFlag.createMany({ data: flagRows });
      }

      if (changes.length > 0) {
        await tx.agentDeviceChange.createMany({
          data: changes.map((c) => ({
            deviceId: device.id,
            kind: c.kind,
            severity: c.severity,
            field: clamp(c.field, L.changeField),
            oldValue: clamp(c.oldValue, L.changeValue),
            newValue: clamp(c.newValue, L.changeValue),
            detail: clamp(c.detail, L.changeDetail),
          })),
        });
      }

      // full scan ก็นับเป็น heartbeat ของชั่วโมงนี้ด้วย (เครื่องออนไลน์แน่นอน)
      await tx.agentHeartbeatBucket.upsert({
        where: { deviceId_hourBucket: { deviceId: device.id, hourBucket } },
        update: {},
        create: { deviceId: device.id, hourBucket },
      });
    });

    const flaggedCount = blacklistMatches.size + (edrInstalled ? 0 : 1) + (stalePatch ? 1 : 0);
    return NextResponse.json({ success: true, flaggedCount, changesLogged: changes.length });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "full-scan failed" },
      { status: 500 }
    );
  }
}
