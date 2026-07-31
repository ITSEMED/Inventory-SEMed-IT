"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { generateTrackToken } from "@/lib/track-token-server";

export type PmTokenResult = { ok: true; token: string } | { ok: false; error: string };

/** คืน pmPublicToken เดิมถ้ามีอยู่แล้ว ไม่งั้นสร้างใหม่ (สุ่ม 8 ตัว, retry ถ้าชนกัน) แล้วบันทึกทันที
 *  เรียกตอนกดพิมพ์สติ๊กเกอร์ครั้งแรกของเครื่องนั้น — token ผูกกับเครื่องตลอดชีพ ไม่มีวันเปลี่ยน */
export async function getOrCreatePmPublicToken(assetId: number): Promise<PmTokenResult> {
  try {
    await requireCap("pm:write");
    const existing = await prisma.asset.findUnique({ where: { id: assetId }, select: { pmPublicToken: true } });
    if (!existing) return { ok: false, error: "ไม่พบอุปกรณ์นี้" };
    if (existing.pmPublicToken) return { ok: true, token: existing.pmPublicToken };

    for (let attempt = 0; ; attempt++) {
      const token = generateTrackToken();
      try {
        // where กัน race: ถ้าระหว่างที่เรา findUnique มีคำขออื่นตั้ง token ให้เครื่องนี้ไปแล้ว
        // (pmPublicToken ไม่ null อีกต่อไป) count จะเป็น 0 แทนที่จะ throw — ไปอ่านค่าที่เขาตั้งไว้แทน
        // ไม่ใช่คืน token ของเราเองที่ไม่ได้ถูกบันทึกจริง (สติ๊กเกอร์จะพิมพ์ QR ที่ตายไปแล้ว)
        const r = await prisma.asset.updateMany({ where: { id: assetId, pmPublicToken: null }, data: { pmPublicToken: token } });
        if (r.count === 0) {
          const winner = await prisma.asset.findUnique({ where: { id: assetId }, select: { pmPublicToken: true } });
          if (winner?.pmPublicToken) return { ok: true, token: winner.pmPublicToken };
          throw new Error("ตั้ง token ไม่สำเร็จ");
        }
        return { ok: true, token };
      } catch (e) {
        const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (dup && attempt < 4) continue;
        throw e;
      }
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เวอร์ชันหลายเครื่องพร้อมกัน (ปุ่ม "สร้าง PDF" เลือกได้หลายแถว) — ข้ามตัวที่ล้มเหลว ไม่ทำให้ทั้งชุดพัง
 *  อ่านทุกเครื่องครั้งเดียวด้วย findMany แทนวน findUnique ทีละตัว — ตอนพิมพ์ครั้งแรกอาจเลือกพร้อมกัน
 *  เป็นร้อยเครื่อง การยิง 1 query อ่านทั้งหมดก่อน แล้วมิ้นต์ token เฉพาะตัวที่ยังไม่มี ลดจาก 2N round-trip
 *  ตามลำดับเหลือ 1 round-trip อ่าน + N round-trip เขียนเฉพาะตัวที่ต้องสร้างจริง */
export async function getOrCreatePmPublicTokens(assetIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (assetIds.length === 0) return out;
  try {
    await requireCap("pm:write");
  } catch {
    return out;
  }
  const assets = await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, pmPublicToken: true } });
  const needsToken: number[] = [];
  for (const a of assets) {
    if (a.pmPublicToken) out.set(a.id, a.pmPublicToken);
    else needsToken.push(a.id);
  }
  for (const id of needsToken) {
    const r = await getOrCreatePmPublicToken(id);
    if (r.ok) out.set(id, r.token);
  }
  return out;
}
