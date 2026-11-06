"use server";

import { requireCap } from "@/lib/actions/_session";
import { createBackup, listBackups, getBackupDownloadUrl, deleteBackup, type BackupFile } from "@/lib/backup";
import { runBackupIntegrityCheck, getLastRestoreDrillResult, type IntegrityCheckResult } from "@/lib/backup-integrity";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/actions/audit";
import { todayISOInThailand } from "@/lib/utils";
import { validateDrill, normalizeChecks, addMonthsISO, drillResultLabel, DRILL_INTERVAL_MONTHS, type DrillInput, type DrillErrors } from "@/lib/backup-drill.pure";

const DRILL_DUE_KEY = "next_restore_drill_due";

export async function runManualBackup(): Promise<{ success: boolean; error?: string; tableCounts?: Record<string, number> }> {
  try {
    const op = await requireCap("backup:manage");
    const { tableCounts } = await createBackup("manual");
    await logAudit({ entity: "backup", action: "create", byEmail: op.email, summary: `กดสำรองข้อมูลเอง (${Object.keys(tableCounts).length} ตาราง)` });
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
  const op = await requireCap("backup:manage");
  const url = await getBackupDownloadUrl(name);
  // ไฟล์สำรองมีข้อมูลทุกตาราง — ใครดาวน์โหลดออกไปเมื่อไรต้องตามได้
  if (url) await logAudit({ entity: "backup", entityRef: name, action: "view", byEmail: op.email, summary: `ดาวน์โหลดไฟล์สำรอง ${name}` });
  return { url };
}

export async function removeBackup(name: string): Promise<{ success: boolean; error?: string }> {
  try {
    const op = await requireCap("backup:manage");
    await deleteBackup(name);
    await logAudit({ entity: "backup", entityRef: name, action: "delete", byEmail: op.email, summary: `ลบไฟล์สำรอง ${name}` });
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
    const op = await requireCap("backup:manage");
    // รับเฉพาะ yyyy-mm-dd ที่เป็นวันที่จริง หรือว่าง (= ยกเลิกกำหนด) — เดิมเก็บตามที่ส่งมา ค่าเพี้ยนทำให้ป้ายนับวันขึ้น NaN
    if (dateIso) {
      const d = new Date(`${dateIso}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dateIso) {
        return { success: false, error: "วันที่ไม่ถูกต้อง" };
      }
    }
    await logAudit({ entity: "backup", entityRef: DRILL_DUE_KEY, action: "update", byEmail: op.email, summary: dateIso ? `ตั้งกำหนดซ้อมกู้คืนครั้งถัดไป ${dateIso}` : "ยกเลิกกำหนดซ้อมกู้คืน" });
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
    const op = await requireCap("backup:manage");
    const result = await runBackupIntegrityCheck();
    await logAudit({ entity: "backup", entityRef: result.backupFile ?? undefined, action: "update", byEmail: op.email, summary: `กดตรวจความสมบูรณ์ไฟล์สำรอง — ${result.ok ? "ผ่าน" : "ไม่ผ่าน"}` });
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

export type RestoreDrillRow = {
  id: number; drilledOn: string; backupFile: string; target: string; durationMin: number | null;
  checks: string[]; result: string; note: string | null; byEmail: string;
};

/** ประวัติการซ้อมกู้คืน ใหม่สุดก่อน — ค่าเป็น string ล้วน (ส่งลง client ได้) */
export async function listRestoreDrills(): Promise<RestoreDrillRow[]> {
  await requireCap("backup:manage");
  const rows = await prisma.backupRestoreDrill.findMany({ orderBy: [{ drilledOn: "desc" }, { id: "desc" }], take: 50 });
  return rows.map((r) => ({
    id: r.id, drilledOn: r.drilledOn.toISOString().slice(0, 10), backupFile: r.backupFile, target: r.target,
    durationMin: r.durationMin, checks: r.checks, result: r.result, note: r.note, byEmail: r.byEmail,
  }));
}

/**
 * บันทึกผลซ้อมกู้คืน (บันทึกอย่างเดียว ไม่ได้กู้ข้อมูลในระบบ) แล้วตั้งรอบถัดไป = วันที่ซ้อม + 3 เดือน
 * ไม่มีทางแก้/ลบผ่านหน้าเว็บ — เป็นหลักฐาน ISO · ตรวจข้อมูลด้วย validateDrill ชุดเดียวกับหน้าต่าง
 */
export async function recordRestoreDrill(input: DrillInput): Promise<{ success: boolean; error?: string; errors?: DrillErrors; nextDue?: string }> {
  try {
    const op = await requireCap("backup:manage");
    const clean: DrillInput = {
      drilledOn: String(input.drilledOn ?? ""), backupFile: String(input.backupFile ?? "").trim(), target: String(input.target ?? ""),
      durationMin: input.durationMin == null ? null : Number(input.durationMin), checks: normalizeChecks(Array.isArray(input.checks) ? input.checks.map(String) : []),
      result: String(input.result ?? ""), note: String(input.note ?? "").trim().slice(0, 2000),
    };
    const errors = validateDrill(clean, todayISOInThailand());
    if (Object.keys(errors).length) return { success: false, error: "ข้อมูลยังไม่ครบ", errors };

    const nextDue = addMonthsISO(clean.drilledOn, DRILL_INTERVAL_MONTHS);
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.backupRestoreDrill.create({
        data: {
          drilledOn: new Date(`${clean.drilledOn}T00:00:00Z`), backupFile: clean.backupFile, target: clean.target,
          durationMin: clean.durationMin, checks: clean.checks, result: clean.result, note: clean.note || null, byEmail: op.email ?? "unknown",
        },
      });
      // รอบถัดไปเลื่อนตามการซ้อมล่าสุดเสมอ — ซ้อมย้อนหลัง (วันที่เก่ากว่าครั้งล่าสุด) ไม่ดึงกำหนดถอยกลับ
      const latest = await tx.backupRestoreDrill.findFirst({ orderBy: [{ drilledOn: "desc" }, { id: "desc" }], select: { drilledOn: true } });
      const due = addMonthsISO((latest?.drilledOn ?? created.drilledOn).toISOString().slice(0, 10), DRILL_INTERVAL_MONTHS);
      await tx.appSetting.upsert({ where: { key: DRILL_DUE_KEY }, update: { value: due }, create: { key: DRILL_DUE_KEY, value: due } });
      return { ...created, due };
    });
    await logAudit({
      entity: "backup", entityId: row.id, entityRef: clean.backupFile, action: "create", byEmail: op.email,
      summary: `บันทึกผลซ้อมกู้คืน ${clean.drilledOn} — ${drillResultLabel(clean.result)} · รอบถัดไป ${row.due}`,
    });
    revalidatePath("/settings/backup");
    return { success: true, nextDue: row.due ?? nextDue };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกผลซ้อมไม่สำเร็จ" };
  }
}
