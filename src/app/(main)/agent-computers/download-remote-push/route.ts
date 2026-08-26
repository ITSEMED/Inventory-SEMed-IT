import { NextResponse } from "next/server";
import { requireCap } from "@/lib/actions/_session";
import { renderRemotePushScript } from "@/lib/agent-computers/remote-push-script-template";

export const runtime = "nodejs";

/**
 * ดาวน์โหลดสคริปต์ push ระยะไกล — ไม่มี secret ฝังอยู่เลย (ต่างจาก /agent-computers/download)
 * งานเดียวคือเรียก agent-computers-install.ps1 (ดาวน์โหลดแยก) ผ่าน PowerShell Remoting เข้าไป
 * ติดตั้งหลายเครื่องพร้อมกัน — ดู remote-push-script-template.ts
 */
export async function GET() {
  await requireCap("agent:read");

  const script = renderRemotePushScript();
  // BOM: PowerShell 5.1 อ่านไฟล์ .ps1 ที่ไม่มี BOM เป็น ANSI codepage ของเครื่อง — เหมือน download/route.ts
  const withBom = "﻿" + script;

  return new NextResponse(withBom, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="agent-computers-remote-push.ps1"`,
      "Cache-Control": "no-store",
    },
  });
}
