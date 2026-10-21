import "server-only";
import { prisma } from "@/lib/prisma";
import { getBulkLinkSuggestions } from "@/lib/agent-computers/asset-link";
import { AGENT_ENROLLMENT } from "@/lib/agent-computers/enrollment";

/** แถวของคิวรออนุมัติ — JSON ล้วน (เวลาเป็นนาทีที่ผ่านมาแล้ว คิดฝั่ง server) */
export type EnrollmentQueueRow = {
  id: number;
  hostname: string;
  ipAddress: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNo: string | null;
  osName: string | null;
  loggedOnUser: string | null;
  status: "pending" | "rejected";
  firstSeenMinutes: number;
  decidedMinutes: number | null;
  decidedBy: string | null;
  /** รหัสทรัพย์สินในทะเบียนที่ S/N ตรงกันเป๊ะ (เฉพาะความมั่นใจ "high" ของ getBulkLinkSuggestions) */
  serialMatchAssetCode: string | null;
};

/** เครื่องรออนุมัติ + ที่ปฏิเสธแล้ว สำหรับการ์ดบนแท็บรายการเครื่อง (enrollment.ts) */
export async function getAgentEnrollmentQueue(now: number = Date.now()): Promise<EnrollmentQueueRow[]> {
  const devices = await prisma.agentDevice.findMany({
    where: { enrollmentStatus: { in: [AGENT_ENROLLMENT.pending, AGENT_ENROLLMENT.rejected] } },
    select: {
      id: true, hostname: true, ipAddress: true, manufacturer: true, model: true, serialNo: true, baseboardSerial: true,
      osName: true, loggedOnUser: true, enrollmentStatus: true, enrollmentDecidedAt: true, enrollmentDecidedBy: true, firstSeenAt: true,
    },
    orderBy: [{ firstSeenAt: "desc" }],
    take: 200,
  });
  if (devices.length === 0) return [];
  const suggestions = await getBulkLinkSuggestions(prisma, devices);
  const mins = (d: Date) => Math.max(0, Math.floor((now - d.getTime()) / 60000));
  return devices.map((d, i) => ({
    id: d.id,
    hostname: d.hostname,
    ipAddress: d.ipAddress,
    manufacturer: d.manufacturer,
    model: d.model,
    serialNo: d.serialNo,
    osName: d.osName,
    loggedOnUser: d.loggedOnUser,
    status: d.enrollmentStatus === AGENT_ENROLLMENT.rejected ? "rejected" : "pending",
    firstSeenMinutes: mins(d.firstSeenAt),
    decidedMinutes: d.enrollmentDecidedAt ? mins(d.enrollmentDecidedAt) : null,
    decidedBy: d.enrollmentDecidedBy,
    serialMatchAssetCode: suggestions[i].find((s) => s.confidence === "high")?.assetCode ?? null,
  }));
}
