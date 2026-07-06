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
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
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
