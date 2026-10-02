"use server";

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { generateTrackToken } from "@/lib/track-token-server";

export type PmTokenResult = { ok: true; token: string } | { ok: false; error: string };

/** เขียน token ใหม่แบบ atomic ให้เครื่องที่ยืนยันแล้วว่ายังไม่มี token (pmPublicToken: null)
 *  ใช้ทั้งจาก getOrCreatePmPublicToken (เดี่ยว) และ getOrCreatePmPublicTokens (ชุด) — แยกออกมา
 *  กันโค้ด retry ซ้ำกัน และให้เวอร์ชันชุดไม่ต้อง findUnique/requireCap ซ้ำทั้งที่ findMany + requireCap
 *  ระดับบนเช็คไปแล้วว่าแถวนี้มีอยู่จริงและยังไม่มี token */
async function mintPmPublicToken(assetId: number): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    const token = generateTrackToken();
    try {
      const r = await prisma.asset.updateMany({ where: { id: assetId, pmPublicToken: null }, data: { pmPublicToken: token } });
      if (r.count === 0) {
        // มีคนอื่นตั้ง token ให้เครื่องนี้ไปแล้วระหว่างที่เรากำลังเขียน — อ่านค่าที่เขาตั้งไว้แทน
        const winner = await prisma.asset.findUnique({ where: { id: assetId }, select: { pmPublicToken: true } });
        return winner?.pmPublicToken ?? null;
      }
      return token;
    } catch (e) {
      const dup = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
      if (dup && attempt < 4) continue;
      throw e;
    }
  }
}

/** คืน pmPublicToken เดิมถ้ามีอยู่แล้ว ไม่งั้นสร้างใหม่ (สุ่ม 8 ตัว, retry ถ้าชนกัน) แล้วบันทึกทันที
 *  เรียกตอนกดพิมพ์สติ๊กเกอร์ครั้งแรกของเครื่องนั้น — token ผูกกับเครื่องตลอดชีพ ไม่มีวันเปลี่ยน */
export async function getOrCreatePmPublicToken(assetId: number): Promise<PmTokenResult> {
  try {
    await requireCap("pm:update");
    const existing = await prisma.asset.findUnique({ where: { id: assetId }, select: { pmPublicToken: true } });
    if (!existing) return { ok: false, error: "ไม่พบอุปกรณ์นี้" };
    if (existing.pmPublicToken) return { ok: true, token: existing.pmPublicToken };

    const token = await mintPmPublicToken(assetId);
    if (!token) return { ok: false, error: "ตั้ง token ไม่สำเร็จ" };
    return { ok: true, token };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เวอร์ชันหลายเครื่องพร้อมกัน (ปุ่ม "สร้าง PDF" เลือกได้หลายแถว) — ข้ามตัวที่ล้มเหลว ไม่ทำให้ทั้งชุดพัง
 *  อ่านทุกเครื่องครั้งเดียวด้วย findMany แล้ว mint token ตรงๆ เฉพาะตัวที่ต้องสร้าง (ไม่เรียก
 *  getOrCreatePmPublicToken ซ้ำ เพราะจะ findUnique/requireCap ซ้ำทั้งที่เช็คไปแล้วข้างบน)
 *  ตอนพิมพ์ครั้งแรกอาจเลือกพร้อมกันเป็นร้อยเครื่อง เหลือ 1 อ่าน + เฉพาะ N เขียนที่ต้องสร้างจริง */
export async function getOrCreatePmPublicTokens(assetIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (assetIds.length === 0) return out;
  try {
    await requireCap("pm:update");
  } catch {
    return out;
  }
  const assets = await prisma.asset.findMany({ where: { id: { in: assetIds } }, select: { id: true, pmPublicToken: true } });
  const needsToken: number[] = [];
  for (const a of assets) {
    if (a.pmPublicToken) out.set(a.id, a.pmPublicToken);
    else needsToken.push(a.id);
  }
  // mint แบบขนานทีละชุด — เดิม await ทีละเครื่องเรียงกัน ตอนพิมพ์ครั้งแรกแบบ "เลือกทั้งหมด" (~370 เครื่อง)
  // = ยิง DB 370 รอบต่อกันเป็นทอดๆ กินเวลาหลายสิบวินาที เสี่ยงชน timeout ของ serverless ก่อนได้ token ครบ
  // จำกัด 10 พร้อมกันไม่ให้ connection pool ของ Supabase ตัน — ยังแยก fail รายเครื่องเหมือนเดิม
  const CONCURRENCY = 10;
  for (let i = 0; i < needsToken.length; i += CONCURRENCY) {
    const batch = needsToken.slice(i, i + CONCURRENCY);
    const minted = await Promise.all(
      batch.map(async (id) => {
        try {
          return [id, await mintPmPublicToken(id)] as const;
        } catch {
          return [id, null] as const; // ข้ามเครื่องนี้ ไม่ทำให้ทั้งชุดพัง
        }
      })
    );
    for (const [id, token] of minted) if (token) out.set(id, token);
  }
  return out;
}
