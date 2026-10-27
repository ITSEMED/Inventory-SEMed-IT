import { NextRequest, NextResponse } from "next/server";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/client-ip";
import { generateScreenToken, hashScreenToken } from "@/lib/signage/signage-server";
import { PAIR_TTL_MS, isPairExpired, newPairCode } from "@/lib/signage/pairing.pure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_PER_IP = 30; // NAT เดียวทั้งโรงพยาบาล: ติดตั้งหลายจอพร้อมกันต้องไม่ชนเพดาน
const WINDOW_MS = 10 * 60_000;

function safeEq(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** จอเปิดแอปครั้งแรก → ขอรหัส 6 หลักให้ IT พิมพ์ที่หลังบ้าน (token จริงไม่ถูกเก็บ/ส่งตรงนี้ — ดู GET) */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const now = new Date();
  const recent = await prisma.signagePairing.count({ where: { ip, createdAt: { gt: new Date(now.getTime() - WINDOW_MS) } } });
  if (recent >= MAX_PER_IP) return NextResponse.json({ error: "rate limited" }, { status: 429, headers: NO_STORE });

  // code เป็น @unique ทั้งตาราง → เก็บกวาดแถวที่หมดอายุก่อน แล้วค่อยสุ่ม (ชนกับแถวที่ยังไม่หมดอายุ = สุ่มใหม่)
  await prisma.signagePairing.deleteMany({ where: { expiresAt: { lte: now } } });
  const expiresAt = new Date(now.getTime() + PAIR_TTL_MS);
  const claim = randomBytes(24).toString("base64url");
  const userAgent = (request.headers.get("user-agent") ?? "").slice(0, 300) || null;
  for (let i = 0; i < 8; i++) {
    const code = newPairCode(() => randomInt(0, 1_000_000) / 1_000_000);
    try {
      await prisma.signagePairing.create({ data: { code, claimToken: claim, expiresAt, ip, userAgent } });
      return NextResponse.json({ code, claim, expiresAt: expiresAt.toISOString() }, { headers: NO_STORE });
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  return NextResponse.json({ error: "try again" }, { status: 503, headers: NO_STORE });
}

/** จอ poll ทุกไม่กี่วินาที: waiting → paired (ได้ token ครั้งเดียว แล้วล้าง claimToken) */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code") ?? "";
  const claim = request.nextUrl.searchParams.get("claim") ?? "";
  const notFound = () => NextResponse.json({ error: "not found" }, { status: 404, headers: NO_STORE });
  if (!/^\d{6}$/.test(code) || !claim) return notFound();

  const p = await prisma.signagePairing.findUnique({ where: { code } });
  if (!p || !p.claimToken || !safeEq(p.claimToken, claim)) return notFound();
  const now = new Date();
  if (isPairExpired(p.expiresAt, now)) return NextResponse.json({ error: "expired" }, { status: 410, headers: NO_STORE });
  if (p.screenId === null) return NextResponse.json({ status: "waiting" }, { headers: NO_STORE });

  const token = generateScreenToken();
  const screenId = p.screenId;
  // updateMany มีเงื่อนไข claimToken เดิม → poll ซ้อนกันสองครั้งได้ token แค่ครั้งเดียว
  const won = await prisma.$transaction(async (tx) => {
    const claimed = await tx.signagePairing.updateMany({ where: { id: p.id, claimToken: p.claimToken }, data: { claimToken: null } });
    if (claimed.count !== 1) return false;
    await tx.signageScreen.update({ where: { id: screenId }, data: { tokenHash: hashScreenToken(token), pairedAt: now } });
    return true;
  });
  if (!won) return notFound();
  return NextResponse.json({ status: "paired", token }, { headers: NO_STORE });
}
