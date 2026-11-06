import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron-auth";
import { createBackup } from "@/lib/backup";
import { runStorageGc } from "@/lib/storage-gc";
import { runBackupIntegrityCheck } from "@/lib/backup-integrity";
import { rotateAgentSharedSecretIfDue } from "@/lib/agent-computers/shared-secret";
import { runTrashAutoPurge } from "@/lib/trash-auto-purge";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Triggered by Vercel Cron (see vercel.json) once per day.
 * Protected by CRON_SECRET — Vercel Cron sends this as a Bearer token automatically
 * when the env var is set: https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs
 */
export async function GET(request: NextRequest) {
  const startedAt = Date.now();
  // Fail-closed: ต้องตั้ง CRON_SECRET และ header ต้องตรง (ถ้าไม่ตั้ง = ปฏิเสธ ไม่เปิดโล่ง)
  if (!isCronAuthorized(request.headers.get("authorization"))) {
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
    // เช็คทุกวันว่า Agent Computers shared secret ถึงกำหนดหมุนหรือยัง (ทุก 7 วัน) — piggyback ที่นี่เหมือน
    // gc/drill กันเกินโควตา cron ของ Vercel Hobby (2 งาน) เช็คทุกวันแทนผูกวันตายตัว ทนต่อ cron รันพลาดวันใดวันหนึ่ง
    let agentSecretRotation: Awaited<ReturnType<typeof rotateAgentSharedSecretIfDue>> | null = null;
    try { agentSecretRotation = await rotateAgentSharedSecretIfDue(); } catch (e) { console.error("agent secret rotation check failed:", (e as Error).message); }
    // ล้างถังขยะอัตโนมัติ (ตั้งที่ /settings/trash) — อยู่ที่นี่เพราะต้องรันหลังสำรองข้อมูลสำเร็จ: ของที่ลบถาวรวันนี้
    // จึงอยู่ในไฟล์สำรองล่าสุดเสมอ · ใช้งบเวลาที่เหลือ (เผื่อ 8 วิ ก่อนครบ maxDuration) ไม่ทันก็ต่อพรุ่งนี้
    let trashPurge: Awaited<ReturnType<typeof runTrashAutoPurge>> | null = null;
    try { trashPurge = await runTrashAutoPurge(Date.now(), startedAt + (maxDuration - 8) * 1000); } catch (e) { console.error("trash auto purge failed:", (e as Error).message); }
    return NextResponse.json({ success: true, path, tableCounts, mirrored, gc, drill, agentSecretRotation, trashPurge });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "backup failed" },
      { status: 500 }
    );
  }
}
