import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/actions/_session";
import { renderAgentScript } from "@/lib/agent-computers/agent-script-template";

export const runtime = "nodejs";

const AGENT_VERSION = "1.0.0";

/**
 * ดาวน์โหลดสคริปต์ติดตั้ง Agent Computers — ต้อง login ก่อน (requireAuth) เพราะสคริปต์
 * มี AGENT_REPORT_SECRET ฝังอยู่ข้างใน generate สดทุกครั้ง ไม่ใช้ไฟล์ static.
 */
export async function GET(request: NextRequest) {
  await requireAuth();

  const secret = process.env.AGENT_REPORT_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "AGENT_REPORT_SECRET ยังไม่ได้ตั้งค่าในระบบ — ติดต่อผู้ดูแลระบบ" },
      { status: 500 }
    );
  }

  const serverUrl =
    (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "") ||
    `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`;

  const script = renderAgentScript({ serverUrl, sharedSecret: secret, agentVersion: AGENT_VERSION });

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": 'attachment; filename="agent-computers-install.ps1"',
      "Cache-Control": "no-store",
    },
  });
}
