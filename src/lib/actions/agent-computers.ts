"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { AGENT_FIELD_LIMITS as L, clamp } from "@/lib/agent-computers/limits";
import { requireCap } from "./_session";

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
    await requireCap("agent:write");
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
 * ผูก AgentDevice เข้ากับ Asset ด้วยมือ — สำหรับกรณี auto-link (serial ตรงกัน) ทำไม่ได้
 * (เครื่องประกอบเองไม่มี serial, หรือ serial ตรงกันหลายราย) คนต้องยืนยันเองว่าเป็นเครื่องเดียวกันจริง
 */
export async function linkAgentDeviceToAsset(deviceId: number, assetId: number): Promise<Result> {
  try {
    await requireCap("agent:write");
    const existing = await prisma.agentDevice.findUnique({ where: { assetId }, select: { id: true, hostname: true } });
    if (existing && existing.id !== deviceId) {
      return { ok: false, error: `Asset นี้ผูกกับเครื่อง "${existing.hostname}" อยู่แล้ว — ต้องถอนก่อน` };
    }
    await prisma.agentDevice.update({ where: { id: deviceId }, data: { assetId, assetLinkedVia: "manual" } });
    revalidatePath(`/agent-computers/${deviceId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function unlinkAgentDeviceFromAsset(deviceId: number): Promise<Result> {
  try {
    await requireCap("agent:write");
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
    await requireCap("agent:write");
    await prisma.agentDevice.delete({ where: { id: deviceId } });
    revalidatePath("/agent-computers");
    revalidatePath("/agent-computers/devices");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function addBlacklistEntry(keyword: string, category?: string): Promise<Result> {
  try {
    await requireCap("agent:write");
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
    await requireCap("agent:write");
    await prisma.softwareBlacklistEntry.update({ where: { id }, data: { isActive } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeBlacklistEntry(id: number): Promise<Result> {
  try {
    await requireCap("agent:write");
    await prisma.softwareBlacklistEntry.delete({ where: { id } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function addEdrProductName(keyword: string): Promise<Result> {
  try {
    await requireCap("agent:write");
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
    await requireCap("agent:write");
    await prisma.edrProductName.update({ where: { id }, data: { isActive } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeEdrProductName(id: number): Promise<Result> {
  try {
    await requireCap("agent:write");
    await prisma.edrProductName.delete({ where: { id } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
