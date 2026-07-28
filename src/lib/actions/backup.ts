"use server";

import { requireCap } from "@/lib/actions/_session";
import { createBackup, listBackups, getBackupDownloadUrl, deleteBackup, type BackupFile } from "@/lib/backup";
import { runBackupIntegrityCheck, getLastRestoreDrillResult, type IntegrityCheckResult } from "@/lib/backup-integrity";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";

const DRILL_DUE_KEY = "next_restore_drill_due";

export async function runManualBackup(): Promise<{ success: boolean; error?: string; tableCounts?: Record<string, number> }> {
  try {
    await requireCap("backup:manage");
    const { tableCounts } = await createBackup("manual");
    revalidatePath("/settings/backup");
    return { success: true, tableCounts };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "สำรองข้อมูลล้มเหลว" };
  }
}

export async function fetchBackupList(): Promise<BackupFile[]> {
  await requireCap("backup:manage");
  return listBackups();
}

export async function downloadBackup(name: string): Promise<{ url: string | null }> {
  await requireCap("backup:manage");
  const url = await getBackupDownloadUrl(name);
  return { url };
}

export async function removeBackup(name: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireCap("backup:manage");
    await deleteBackup(name);
    revalidatePath("/settings/backup");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ลบไฟล์ล้มเหลว" };
  }
}

/** วันที่ครบกำหนดซ้อมกู้คืน (restore drill) รอบถัดไป — เก็บใน AppSetting (ไม่ต้อง migration) */
export async function getNextRestoreDrillDue(): Promise<string | null> {
  await requireCap("backup:manage");
  const row = await prisma.appSetting.findUnique({ where: { key: DRILL_DUE_KEY } });
  return row?.value ?? null;
}

export async function setNextRestoreDrillDue(dateIso: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireCap("backup:manage");
    await prisma.appSetting.upsert({
      where: { key: DRILL_DUE_KEY },
      update: { value: dateIso || null },
      create: { key: DRILL_DUE_KEY, value: dateIso || null },
    });
    revalidatePath("/settings/backup");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

/** ตรวจสอบความสมบูรณ์ของไฟล์ backup ล่าสุดทันที (ไม่ใช่การกู้คืนจริง — อ่านอย่างเดียว ปลอดภัยที่จะกดซ้ำ) */
export async function runIntegrityCheckNow(): Promise<{ success: boolean; error?: string; result?: IntegrityCheckResult }> {
  try {
    await requireCap("backup:manage");
    const result = await runBackupIntegrityCheck();
    revalidatePath("/settings/backup");
    return { success: true, result };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ตรวจสอบล้มเหลว" };
  }
}

export async function getLastRestoreDrillSummary(): Promise<IntegrityCheckResult | null> {
  await requireCap("backup:manage");
  return getLastRestoreDrillResult();
}
