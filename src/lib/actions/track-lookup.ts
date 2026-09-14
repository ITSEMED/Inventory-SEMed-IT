"use server";

import { prisma } from "@/lib/prisma";
import { normalizeTrackToken, TRACK_TOKEN_LENGTH } from "@/lib/track-token";

export type TrackKind = "repair" | "procurement" | "loan" | "access" | "design" | "idea";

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
