"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { generateAccessApprovalToken, hashAccessToken } from "@/lib/access-request-token-server";
import { accessApprovalUrl, ACCESS_TOKEN_TTL_DAYS } from "@/lib/access-request-token";

type ActionResult = { ok: boolean; error?: string };

/**
 * ออกลิงก์อนุมัติเฉพาะกิจ — สำหรับผู้บังคับบัญชา/กรรมการผู้จัดการที่ไม่มีบัญชีเข้าระบบ หรือไม่ค่อย
 * เข้าออฟฟิศ IT คัดลอกลิงก์นี้ไปส่งเองผ่าน LINE (ไม่มีการส่งอัตโนมัติในรอบนี้ — ตกลงกับผู้ใช้แล้ว)
 *
 * คืนตัวโทเคนดิบครั้งเดียวในผลลัพธ์นี้เท่านั้น — ไม่เก็บลง DB (เก็บแค่แฮช) จึงเรียกซ้ำไม่ได้ ต้องออกใหม่
 * ถ้าลืมคัดลอก (revoke ของเก่าทิ้งอัตโนมัติ ป้องกันมีหลายลิงก์ที่ใช้ได้พร้อมกันสำหรับขั้นเดียว)
 */
export async function issueApprovalLink(input: {
  requestId: number;
  stepNo: number;
  issuedToName?: string | null;
}): Promise<ActionResult & { url?: string; expiresAt?: string }> {
  try {
    const op = await requireCap("access:create");
    const request = await prisma.accessRequest.findUnique({ where: { id: input.requestId }, select: { status: true, requestNo: true } });
    if (!request) return { ok: false, error: "ไม่พบคำขอ" };
    if (request.status !== "pending") return { ok: false, error: "คำขอนี้ไม่ได้อยู่ระหว่างการอนุมัติแล้ว" };

    const step = await prisma.accessRequestStep.findFirst({ where: { requestId: input.requestId, stepNo: input.stepNo } });
    if (!step) return { ok: false, error: "ไม่พบขั้นอนุมัตินี้" };
    if (!step.allowMagicLink) return { ok: false, error: "ขั้นนี้ไม่อนุญาตให้ออกลิงก์อนุมัติ" };
    if (step.decision !== "pending") return { ok: false, error: "ขั้นนี้ถูกตัดสินใจไปแล้ว" };

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
    if (!siteUrl) return { ok: false, error: "ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL — ออกลิงก์ไม่ได้" };

    const raw = generateAccessApprovalToken();
    const expiresAt = new Date(Date.now() + ACCESS_TOKEN_TTL_DAYS * 86400000);

    await prisma.$transaction(async (tx) => {
      // เพิกถอนลิงก์เก่าของขั้นเดียวกันที่ยังไม่หมดอายุ/ยังไม่ใช้ — กันมีหลายลิงก์ใช้ได้พร้อมกัน
      await tx.accessApprovalToken.updateMany({
        where: { stepId: step.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.accessApprovalToken.create({
        data: {
          requestId: input.requestId,
          stepId: step.id,
          tokenHash: hashAccessToken(raw),
          expiresAt,
          issuedByEmail: op.email,
          issuedToName: input.issuedToName?.trim() || null,
        },
      });
    });

    await logAudit({
      entity: "access_request", entityId: input.requestId, entityRef: request.requestNo, action: "update",
      summary: `ออกลิงก์อนุมัติเฉพาะกิจขั้นที่ ${input.stepNo} (${step.label})${input.issuedToName ? ` ให้ ${input.issuedToName.trim()}` : ""}`,
      byEmail: op.email,
    });
    revalidatePath("/access-requests", "layout");
    return { ok: true, url: accessApprovalUrl(siteUrl, raw), expiresAt: expiresAt.toISOString() };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function revokeApprovalLink(tokenId: number): Promise<ActionResult> {
  try {
    const op = await requireCap("access:update");
    const token = await prisma.accessApprovalToken.findUnique({ where: { id: tokenId }, select: { requestId: true, stepId: true } });
    if (!token) return { ok: false, error: "ไม่พบลิงก์นี้" };
    await prisma.accessApprovalToken.update({ where: { id: tokenId }, data: { revokedAt: new Date() } });
    await logAudit({ entity: "access_request", entityId: token.requestId, action: "update", summary: "เพิกถอนลิงก์อนุมัติเฉพาะกิจ", byEmail: op.email });
    revalidatePath("/access-requests", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type ApprovalTokenSummary = {
  id: number;
  stepId: number;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  issuedToName: string | null;
  issuedByEmail: string | null;
  createdAt: string;
  viewCount: number;
};

/** สรุปสถานะลิงก์ต่อคำขอ — **ไม่คืนตัวโทเคน/แฮช** เห็นได้แค่สถานะ (ใช้แล้ว/หมดอายุ/เพิกถอน) */
export async function listApprovalLinks(requestId: number): Promise<ApprovalTokenSummary[]> {
  await requireCap("access:update");
  const rows = await prisma.accessApprovalToken.findMany({
    where: { requestId },
    orderBy: { createdAt: "desc" },
    select: { id: true, stepId: true, expiresAt: true, usedAt: true, revokedAt: true, issuedToName: true, issuedByEmail: true, createdAt: true, viewCount: true },
  });
  return rows.map((r) => ({
    id: r.id, stepId: r.stepId,
    expiresAt: r.expiresAt.toISOString(), usedAt: r.usedAt?.toISOString() ?? null, revokedAt: r.revokedAt?.toISOString() ?? null,
    issuedToName: r.issuedToName, issuedByEmail: r.issuedByEmail, createdAt: r.createdAt.toISOString(), viewCount: r.viewCount,
  }));
}
