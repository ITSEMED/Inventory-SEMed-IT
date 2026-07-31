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
        await prisma.asset.update({ where: { id: assetId }, data: { pmPublicToken: token } });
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

/** เวอร์ชันหลายเครื่องพร้อมกัน (ปุ่ม "สร้าง PDF" เลือกได้หลายแถว) — ข้ามตัวที่ล้มเหลว ไม่ทำให้ทั้งชุดพัง */
export async function getOrCreatePmPublicTokens(assetIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  for (const id of assetIds) {
    const r = await getOrCreatePmPublicToken(id);
    if (r.ok) out.set(id, r.token);
  }
  return out;
}
