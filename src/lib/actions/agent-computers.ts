"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { requireCap } from "./_session";
import { syncBomFromAgent } from "@/lib/agent-computers/asset-link";
import { rotateAgentSharedSecret } from "@/lib/agent-computers/shared-secret";
import { AGENT_HEALTH_LIMITS, AGENT_HEALTH_THRESHOLDS_KEY } from "@/lib/agent-computers/health-thresholds";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

type Result = { ok: boolean; error?: string };

const SETTINGS_PATH = "/agent-computers/settings";

/**
 * แก้ serial เครื่อง/mainboard เอง — สำหรับเครื่องประกอบเองที่ BIOS ไม่มี serial มาให้
 * full-scan ครั้งถัดไปจะไม่เขียนทับค่านี้ทิ้ง ถ้า agent อ่านได้แค่ null (ดู full-scan/route.ts)
 */
export async function updateAgentDeviceSerial(
  deviceId: number,
  data: { serialNo?: string; baseboardSerial?: string }
): Promise<Result> {
  try {
    await requireCap("agent:update");
    await prisma.agentDevice.update({
      where: { id: deviceId },
      data: {
        serialNo: clamp(data.serialNo, L.serialNo),
        baseboardSerial: clamp(data.baseboardSerial, L.baseboardSerial),
      },
    });
    revalidatePath(`/agent-computers/${deviceId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ผูก 1 เครื่อง (deviceId) เข้ากับ 1 asset — ตัวจริงที่ทำงาน แยกออกมาจาก linkAgentDeviceToAsset
 * (2569-08-26) ให้ bulkLinkAgentDevices เรียกซ้ำได้ทีละคู่ในทรานแซกชันของตัวเอง แต่ละคู่แยกกัน
 * (ไม่รวมทุกคู่ไว้ในทรานแซกชันเดียว) เพื่อไม่ให้ 1 คู่ที่ conflict ทำให้คู่อื่นที่ถูกต้อง rollback ไปด้วย
 */
async function linkOne(deviceId: number, assetId: number): Promise<Result> {
  const existing = await prisma.agentDevice.findUnique({ where: { assetId }, select: { id: true, hostname: true } });
  if (existing && existing.id !== deviceId) {
    return { ok: false, error: `Asset นี้ผูกกับเครื่อง "${existing.hostname}" อยู่แล้ว — ต้องถอนก่อน` };
  }
  await prisma.$transaction(async (tx) => {
    await tx.agentDevice.update({ where: { id: deviceId }, data: { assetId, assetLinkedVia: "manual" } });
    const device = await tx.agentDevice.findUnique({
      where: { id: deviceId },
      select: {
        cpuModel: true,
        ramModules: { select: { serialNo: true, capacityMb: true, speedMhz: true, manufacturer: true, partNumber: true } },
        disks: { select: { serialNo: true, model: true, sizeGb: true, mediaType: true, interfaceType: true } },
        gpus: { select: { name: true, brand: true } },
      },
    });
    if (!device) return;
    const notes = await syncBomFromAgent(tx, assetId, {
      ramModules: device.ramModules,
      disks: device.disks,
      gpus: device.gpus,
      cpuModel: device.cpuModel,
    });
    if (notes.length > 0) {
      await tx.agentDeviceChange.createMany({
        data: notes.map((n) => ({ deviceId, kind: n.kind, severity: n.severity, detail: clamp(n.detail, L.changeDetail) })),
      });
    }
  });
  return { ok: true };
}

/**
 * ผูก AgentDevice เข้ากับ Asset ด้วยมือ — สำหรับกรณี auto-link (serial ตรงกัน) ทำไม่ได้
 * (เครื่องประกอบเองไม่มี serial, หรือ serial ตรงกันหลายราย) คนต้องยืนยันเองว่าเป็นเครื่องเดียวกันจริง
 *
 * ซิงก์ BOM (syncBomFromAgent) ทันทีหลังผูกด้วย — ไม่รอ full-scan รอบถัดไป (วันละครั้ง ตี 3) เพราะเครื่อง
 * ที่ผูกส่วนใหญ่เคยสแกนมาก่อนหน้านี้แล้ว ข้อมูลฮาร์ดแวร์มีอยู่ในมือแล้วแค่รอ assetId ผูกเท่านั้น
 * (ผู้ใช้แจ้ง 2569-08-26 — เดิมต้องรอข้ามวันโดยไม่จำเป็น)
 */
export async function linkAgentDeviceToAsset(deviceId: number, assetId: number): Promise<Result> {
  try {
    await requireCap("agent:update");
    const r = await linkOne(deviceId, assetId);
    revalidatePath(`/agent-computers/${deviceId}`);
    revalidatePath("/assets/item/[assetId]", "page");
    return r;
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ผูกหลายเครื่องพร้อมกัน — สำหรับหน้า bulk link (/agent-computers/link) ตอน rollout ให้ทั้งองค์กร
 * แต่ละคู่แยกกันเอง คู่ไหน conflict (asset ถูกผูกไปแล้ว) ไม่กระทบคู่อื่น
 */
export async function bulkLinkAgentDevices(
  pairs: { deviceId: number; assetId: number }[]
): Promise<{ ok: boolean; results: { deviceId: number; ok: boolean; error?: string }[] }> {
  try {
    await requireCap("agent:update");
    const results: { deviceId: number; ok: boolean; error?: string }[] = [];
    for (const { deviceId, assetId } of pairs) {
      try {
        const r = await linkOne(deviceId, assetId);
        results.push({ deviceId, ok: r.ok, error: r.error });
      } catch (e) {
        results.push({ deviceId, ok: false, error: (e as Error).message });
      }
    }
    revalidatePath("/agent-computers/devices");
    revalidatePath("/agent-computers/link");
    revalidatePath("/agent-computers/rollout");
    revalidatePath("/assets/item/[assetId]", "page");
    return { ok: results.every((r) => r.ok), results };
  } catch (e) {
    return { ok: false, results: pairs.map((p) => ({ deviceId: p.deviceId, ok: false, error: (e as Error).message })) };
  }
}

export async function unlinkAgentDeviceFromAsset(deviceId: number): Promise<Result> {
  try {
    await requireCap("agent:update");
    await prisma.agentDevice.update({ where: { id: deviceId }, data: { assetId: null, assetLinkedVia: null } });
    revalidatePath(`/agent-computers/${deviceId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ลบเครื่องออกจากทะเบียนถาวร (ลบจริง ไม่ใช่ soft-delete) — สำหรับเครื่องที่เลิกใช้/ปลดระวางแล้วจริงๆ
 * ถอนการติดตั้ง agent ออกจากเครื่องอย่างเดียวไม่ลบข้อมูลนี้ (สคริปต์ -Uninstall ไม่เคยยิง API มาบอก
 * ฝั่งเว็บเลย) เครื่องจะค้างเป็น "ออฟไลน์" ตลอดไปถ้าไม่มีปุ่มนี้ — cascade ลบ disk/ram/software/
 * patch/flag ฯลฯ ที่ผูกกับเครื่องนี้ทั้งหมดในตัว (ดู onDelete: Cascade ทุกความสัมพันธ์ใน schema)
 * ไม่กระทบ Asset ที่เคยผูกไว้ (assetId แค่ set null ไปตามธรรมชาติของการลบแถวต้นทาง)
 */
export async function deleteAgentDevice(deviceId: number): Promise<Result> {
  try {
    await requireCap("agent:delete");
    await prisma.agentDevice.delete({ where: { id: deviceId } });
    revalidatePath("/agent-computers");
    revalidatePath("/agent-computers/devices");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * รีเซ็ต token เฉพาะเครื่อง (deviceSecretHash → null) — ให้เครื่องนั้น "graduate" ใหม่ได้อีกครั้ง
 * ด้วย AGENT_REPORT_SECRET กลางในรอบถัดไป ใช้เมื่อเครื่องโดนลง Windows ใหม่/ล้างเครื่อง/ไฟล์ token หาย
 * (จำเป็นตั้งแต่ verifyAgentAuth ปิดช่องให้ secret กลางใช้แทน token เฉพาะเครื่องที่ graduate แล้วไม่ได้อีก
 * — ดู src/lib/agent-computers/auth.ts)
 */
export async function resetAgentDeviceSecret(deviceId: number): Promise<Result> {
  try {
    await requireCap("agent:update");
    await prisma.agentDevice.update({ where: { id: deviceId }, data: { deviceSecretHash: null } });
    revalidatePath(`/agent-computers/${deviceId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ขอสแกนข้อมูลล่าสุด (full-scan) นอกรอบ 3am — เว็บนี้ hosting บน Vercel ไม่มีทางเชื่อมต่อเข้าไปสั่งเครื่อง
 * ในเครือข่าย LAN ของโรงพยาบาลได้โดยตรง แค่ตั้ง flag ไว้ เครื่องจะเห็นเองตอน heartbeat รอบถัดไป (ทุก ~20 นาที)
 * แล้วสั่ง full-scan ทันทีในรอบนั้น (ดู forceFullScanRequestedAt ใน schema, heartbeat/route.ts,
 * Send-Heartbeat ใน agent-script-template.ts) — ไม่ใช่คำสั่ง remote ทันที เป็นแค่คำขอที่รอ pull เอง
 */
export async function requestFullScan(deviceId: number): Promise<Result> {
  try {
    await requireCap("agent:create");
    await prisma.agentDevice.update({ where: { id: deviceId }, data: { forceFullScanRequestedAt: new Date() } });
    revalidatePath(`/agent-computers/${deviceId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function requestFullScanAll(): Promise<Result & { count: number }> {
  try {
    await requireCap("agent:create");
    const { count } = await prisma.agentDevice.updateMany({ data: { forceFullScanRequestedAt: new Date() } });
    revalidatePath("/agent-computers/devices");
    return { ok: true, count };
  } catch (e) {
    return { ok: false, error: (e as Error).message, count: 0 };
  }
}

/**
 * หมุน secret กลางทันที — สำหรับกรณีรู้ว่า secret หลุดจริง (เช่น เผลอแชร์ไฟล์ installer ออกไปนอกองค์กร)
 * ไม่อยากรอรอบหมุนอัตโนมัติ 7 วัน (ดู rotateAgentSharedSecretIfDue ใน shared-secret.ts ที่รันทุกวันใน
 * cron/backup) เครื่องที่ graduate แล้วไม่กระทบเลย (ไม่ใช้ secret กลางอยู่แล้ว) — กระทบเฉพาะเครื่องที่ยัง
 * ไม่เคยติดต่อครั้งแรก/ถูกรีเซ็ต secret และไฟล์ installer เก่าที่ยังไม่ได้ติดตั้ง (ต้องดาวน์โหลดใหม่)
 */
export async function rotateAgentSecretNow(): Promise<Result> {
  try {
    await requireCap("agent:update");
    await rotateAgentSharedSecret();
    revalidatePath("/agent-computers/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function addBlacklistEntry(keyword: string, category?: string): Promise<Result> {
  try {
    await requireCap("agent:create");
    const clean = keyword.trim().toLowerCase();
    if (!clean) return { ok: false, error: "กรุณาระบุคำค้น" };
    await prisma.softwareBlacklistEntry.upsert({
      where: { keyword: clean },
      update: { isActive: true, category: category?.trim() || undefined },
      create: { keyword: clean, category: category?.trim() || null },
    });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function toggleBlacklistEntry(id: number, isActive: boolean): Promise<Result> {
  try {
    await requireCap("agent:update");
    await prisma.softwareBlacklistEntry.update({ where: { id }, data: { isActive } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeBlacklistEntry(id: number): Promise<Result> {
  try {
    await requireCap("agent:update");
    await prisma.softwareBlacklistEntry.delete({ where: { id } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function addEdrProductName(keyword: string): Promise<Result> {
  try {
    await requireCap("agent:create");
    const clean = keyword.trim().toLowerCase();
    if (!clean) return { ok: false, error: "กรุณาระบุชื่อ EDR" };
    await prisma.edrProductName.upsert({
      where: { keyword: clean },
      update: { isActive: true },
      create: { keyword: clean },
    });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function toggleEdrProductName(id: number, isActive: boolean): Promise<Result> {
  try {
    await requireCap("agent:update");
    await prisma.edrProductName.update({ where: { id }, data: { isActive } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeEdrProductName(id: number): Promise<Result> {
  try {
    await requireCap("agent:update");
    await prisma.edrProductName.delete({ where: { id } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * บันทึกเกณฑ์สุขภาพฮาร์ดแวร์ (การ์ดบนหน้าภาพรวม) — เก็บเป็น AppSetting ก้อน JSON เดียว
 * ไม่ใช้ setAppSettings ตัวกลาง เพราะตัวนั้นบังคับ `repair:write` และ revalidate หน้าฝั่ง ticket
 * ซึ่งไม่เกี่ยวกับโมดูลนี้เลย — อันนี้คุมด้วย `agent:write` เหมือน action อื่นในไฟล์นี้
 *
 * หน้าภาพรวมครอบด้วย unstable_cache จึงต้อง updateTag คู่กับ revalidatePath เสมอ ไม่งั้นแก้เกณฑ์
 * แล้วตัวเลขบนการ์ดจะค้างของเดิมได้ถึง 60 วิ (คนแก้จะนึกว่ากดบันทึกไม่ติด)
 */
export async function saveAgentHealthThresholds(input: { batteryHealthMinPercent: number; ramMinGb: number }): Promise<Result> {
  try {
    await requireCap("agent:update");
    const pct = Math.floor(Number(input.batteryHealthMinPercent));
    const gb = Math.floor(Number(input.ramMinGb));
    const pctLimit = AGENT_HEALTH_LIMITS.batteryHealthMinPercent;
    const gbLimit = AGENT_HEALTH_LIMITS.ramMinGb;
    if (!Number.isFinite(pct) || pct < pctLimit.min || pct > pctLimit.max) {
      return { ok: false, error: `เกณฑ์สุขภาพแบตต้องอยู่ระหว่าง ${pctLimit.min}-${pctLimit.max}%` };
    }
    if (!Number.isFinite(gb) || gb < gbLimit.min || gb > gbLimit.max) {
      return { ok: false, error: `เกณฑ์ RAM ต้องอยู่ระหว่าง ${gbLimit.min}-${gbLimit.max} GB` };
    }
    const value = JSON.stringify({ batteryHealthMinPercent: pct, ramMinMb: gb * 1024 });
    await prisma.appSetting.upsert({
      where: { key: AGENT_HEALTH_THRESHOLDS_KEY },
      update: { value },
      create: { key: AGENT_HEALTH_THRESHOLDS_KEY, value },
    });
    updateTag(PAGE_CACHE_TAGS.agentComputers);
    revalidatePath(SETTINGS_PATH);
    revalidatePath("/agent-computers");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
