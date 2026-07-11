"use server";

import { requireCap } from "@/lib/actions/_session";
import { createBackup, listBackups, getBackupDownloadUrl, deleteBackup, type BackupFile } from "@/lib/backup";
import { revalidatePath } from "next/cache";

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
