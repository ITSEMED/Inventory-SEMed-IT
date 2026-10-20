import { NextRequest, NextResponse } from "next/server";
import JSZip from "jszip";
import { requireCap } from "@/lib/actions/_session";
import { renderAgentScript, renderInstallBat, AGENT_SCRIPT_FILENAME, AGENT_CURRENT_VERSION } from "@/lib/agent-computers/agent-script-template";
import { getCurrentAgentSecret } from "@/lib/agent-computers/shared-secret";

export const runtime = "nodejs";

/**
 * ดาวน์โหลด Agent Computers installer — ต้อง login ก่อน (requireAuth) เพราะไฟล์ .ps1 ข้างในมี
 * secret กลาง (ล่าสุดที่หมุนอยู่ตอนนี้ — ดู shared-secret.ts) ฝังอยู่ generate สดทุกครั้ง ไม่ใช้ไฟล์ static.
 * แพ็กเป็น .zip พร้อม install.bat (ดับเบิลคลิกแล้วขอสิทธิ์ Administrator + ติดตั้งให้อัตโนมัติ)
 * เพื่อให้คนที่ไม่ถนัด PowerShell ใช้งานได้ง่ายขึ้น — สคริปต์ข้างในยังเหมือนเดิมทุกอย่าง.
 */
export async function GET(request: NextRequest) {
  // ไฟล์นี้มี secret กลางที่ใช้ลงทะเบียนเครื่องใหม่ได้ — ต้องเป็นคนที่เพิ่มเครื่องได้ (agent:create) ไม่ใช่แค่สิทธิ์ดู
  await requireCap("agent:create");

  const secret = await getCurrentAgentSecret();

  const serverUrl =
    (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "") ||
    `${request.nextUrl.protocol}//${request.headers.get("host") ?? request.nextUrl.host}`;

  const script = renderAgentScript({ serverUrl, sharedSecret: secret, agentVersion: AGENT_CURRENT_VERSION });
  const bat = renderInstallBat();

  const zip = new JSZip();
  // BOM: Windows PowerShell 5.1 อ่านไฟล์ .ps1 ที่ไม่มี BOM เป็น ANSI codepage ของเครื่อง ไม่ใช่ UTF-8
  // — ถ้าวันหลังมีใครใส่อักขระ non-ASCII ลงสคริปต์ BOM จะกัน ParserError ไว้ให้
  // (.bat ใส่ BOM ไม่ได้ เพราะ cmd.exe จะอ่านบรรทัด @echo off เพี้ยน)
  zip.file(AGENT_SCRIPT_FILENAME, "﻿" + script);
  zip.file("install.bat", bat);
  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="agent-computers-installer-v${AGENT_CURRENT_VERSION}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
