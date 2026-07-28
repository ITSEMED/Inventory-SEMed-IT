import { NextRequest, NextResponse } from "next/server";
import { createBackup } from "@/lib/backup";
import { runStorageGc } from "@/lib/storage-gc";
import { runBackupIntegrityCheck } from "@/lib/backup-integrity";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Triggered by Vercel Cron (see vercel.json) once per day.
 * Protected by CRON_SECRET — Vercel Cron sends this as a Bearer token automatically
 * when the env var is set: https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs
 */
export async function GET(request: NextRequest) {
  // Fail-closed: ต้องตั้ง CRON_SECRET และ header ต้องตรง (ถ้าไม่ตั้ง = ปฏิเสธ ไม่เปิดโล่ง)
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const { path, tableCounts, mirrored } = await createBackup("scheduled");
    // เก็บกวาดพื้นที่สัปดาห์ละครั้ง (วันอาทิตย์) — พ่วงกับ backup เพื่อไม่เกินโควตา cron ของ Vercel Hobby (2 งาน)
    let gc: Awaited<ReturnType<typeof runStorageGc>> | null = null;
    if (new Date().getUTCDay() === 0) {
      try { gc = await runStorageGc(Date.now()); } catch (e) { console.error("weekly gc failed:", (e as Error).message); }
    }
    // ตรวจสอบความสมบูรณ์ไฟล์ backup สัปดาห์ละครั้ง (วันพุธ — คนละวันกับ GC กันงานหนักชนกันใน maxDuration เดียว)
    let drill: Awaited<ReturnType<typeof runBackupIntegrityCheck>> | null = null;
    if (new Date().getUTCDay() === 3) {
      try { drill = await runBackupIntegrityCheck(); } catch (e) { console.error("weekly restore drill failed:", (e as Error).message); }
    }
    return NextResponse.json({ success: true, path, tableCounts, mirrored, gc, drill });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "backup failed" },
      { status: 500 }
    );
  }
}
