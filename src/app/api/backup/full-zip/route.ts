import { todayISOInThailand } from "@/lib/utils";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/actions/_session";
import { buildFullBackupZip } from "@/lib/backup";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET() {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 403 });
  }

  try {
    const zip = await buildFullBackupZip();
    const ts = todayISOInThailand();
    return new NextResponse(new Uint8Array(zip), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="full-backup-${ts}.zip"`,
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "full backup failed" },
      { status: 500 }
    );
  }
}
