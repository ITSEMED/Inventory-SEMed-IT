"use server";

import { requireAdmin } from "@/lib/actions/_session";
import { createBackup, listBackups, getBackupDownloadUrl, deleteBackup, type BackupFile } from "@/lib/backup";
import { revalidatePath } from "next/cache";

export async function runManualBackup(): Promise<{ success: boolean; error?: string; tableCounts?: Record<string, number> }> {
  try {
    await requireAdmin();
    const { tableCounts } = await createBackup("manual");
    revalidatePath("/settings/backup");
    return { success: true, tableCounts };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "สำรองข้อมูลล้มเหลว" };
  }
}

export async function fetchBackupList(): Promise<BackupFile[]> {
  await requireAdmin();
  return listBackups();
}

export async function downloadBackup(name: string): Promise<{ url: string | null }> {
  await requireAdmin();
  const url = await getBackupDownloadUrl(name);
  return { url };
}

export async function removeBackup(name: string): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin();
    await deleteBackup(name);
    revalidatePath("/settings/backup");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ลบไฟล์ล้มเหลว" };
  }
}
