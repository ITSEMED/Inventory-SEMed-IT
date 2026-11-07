"use server";

import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";
import { getClientIp } from "@/lib/client-ip";
import { clientInfoFromHeaders, encodeClientInfo } from "@/lib/client-info.pure";

export type TrackKind = "repair" | "procurement" | "loan" | "access" | "design" | "idea";

/** เดารหัสติดตามได้ทีละตัว (8 ตัวอักษร) — ไม่มี auth ป้องกันเลยเพราะเป็น public lookup โดยเจตนา
 *  จึงต้องมีเพดานกันสแกน/เดารหัสรัว ๆ อย่างน้อยระดับ IP (แพทเทิร์นเดียวกับ ticket_upload rate-limit) */
const MAX_PER_WINDOW = 20;
const WINDOW_MS = 10 * 60 * 1000;

/**
 * หารหัสติดตามว่าเป็นเรื่อง "แจ้งซ่อม" / "ขอเบิกอุปกรณ์" / "ยืมอุปกรณ์" / "ขอสิทธิ์ใช้งานระบบ" /
 * "งานสั่งทำกราฟิก" / "ไอเดียปรับปรุงพัฒนาระบบ" — ใช้พาผู้ใช้ไปหน้าติดตามที่ถูกต้องจากช่องค้นหาเดียว
 * (เดิมต้องรู้ก่อนว่าเรื่องของตัวเองเป็นประเภทไหนถึงจะเลือกช่องถูก)
 *
 * รหัสแต่ละระบบ unique แค่ "ภายในตารางตัวเอง" ไม่ได้ unique ข้ามกันทั้ง 6 ระบบ — โอกาสชนกันจริง
 * ต่ำมาก (32^8 ≈ 1.1 ล้านล้านแบบต่อระบบ) จึงไม่คุ้มทำ UI แยกแยะกรณีชนกัน เช็คตามลำดับแล้วคืนที่เจอก่อน
 */
export async function resolveTrackToken(raw: string): Promise<{ kind: TrackKind } | { kind: null }> {
  const token = normalizeTrackToken(raw);
  if (token.length !== TRACK_TOKEN_LENGTH) return { kind: null };

  const h = await headers();
  const ip = getClientIp(h);
  const recent = await prisma.auditLog.count({
    // summary: null = นับเฉพาะการค้นจากช่องรหัส — แถวของ "เรื่องที่ส่งจากเครื่องนี้" (actions/my-sent.ts) มี summary และมีโควตาแยก
    where: { entity: "track_lookup", entityRef: ip.slice(0, 60), summary: null, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
  });
  if (recent >= MAX_PER_WINDOW) return { kind: null };
  // ตัวนับ rate-limit เอง — เขียนไม่สำเร็จก็ไม่บล็อกการค้นหา แค่ลด effectiveness ของเพดานลง
  await prisma.auditLog
    .create({ data: { entity: "track_lookup", entityRef: ip.slice(0, 60), action: "view", client: encodeClientInfo(clientInfoFromHeaders(h)) } })
    .catch((e) => console.error("track_lookup audit log failed (rate-limit counter degraded):", (e as Error).message));

  const [repair, procurement, loan, access, design, idea] = await Promise.all([
    prisma.repairRequest.findUnique({ where: { trackToken: token }, select: { id: true } }),
    prisma.procurementRequest.findUnique({ where: { trackToken: token }, select: { id: true } }),
    prisma.assetLoan.findFirst({ where: { OR: [{ trackToken: token }, { requestGroupToken: token }] }, select: { id: true } }),
    prisma.accessRequest.findUnique({ where: { trackToken: token }, select: { id: true } }),
    prisma.designRequest.findUnique({ where: { trackToken: token }, select: { id: true } }),
    prisma.improvementIdea.findUnique({ where: { trackToken: token }, select: { id: true } }),
  ]);

  if (repair) return { kind: "repair" };
  if (procurement) return { kind: "procurement" };
  if (loan) return { kind: "loan" };
  if (access) return { kind: "access" };
  if (design) return { kind: "design" };
  if (idea) return { kind: "idea" };
  return { kind: null };
}
