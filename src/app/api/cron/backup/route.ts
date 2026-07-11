import { NextRequest, NextResponse } from "next/server";
import { createBackup } from "@/lib/backup";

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
    const { path, tableCounts } = await createBackup("scheduled");
    return NextResponse.json({ success: true, path, tableCounts });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "backup failed" },
      { status: 500 }
    );
  }
}
