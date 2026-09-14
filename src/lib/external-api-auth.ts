import "server-only";
import crypto from "crypto";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export type ExternalApiScope = "employees" | "departments" | "sites";
export const EXTERNAL_API_SCOPES: ExternalApiScope[] = ["employees", "departments", "sites"];

const KEY_PREFIX_TAG = "sxk_"; // "SEMed eXternal Key" — ให้แยกจาก secret ประเภทอื่นได้ทันทีตาแรก

/** สร้าง key จริง (โชว์ให้แอดมินเห็นครั้งเดียวตอนสร้าง) — 32 ไบต์สุ่ม เดาไม่ได้ในทางปฏิบัติ */
export function generateExternalApiKey(): string {
  return `${KEY_PREFIX_TAG}${crypto.randomBytes(32).toString("base64url")}`;
}

/** เก็บเฉพาะแฮชนี้ใน ExternalApiKey.keyHash — หลุด DB แล้วปลอมเป็น key จริงไม่ได้ (เหมือน AccessApprovalToken) */
export function hashExternalApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

/** ส่วนที่ไม่ลับของ key (8 ตัวแรกหลัง prefix) — เก็บไว้ให้ UI แยก key ในรายการได้โดยไม่ต้องโชว์ค่าเต็มซ้ำ */
export function keyDisplayPrefix(rawKey: string): string {
  return rawKey.slice(0, KEY_PREFIX_TAG.length + 8);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// กันยิงรัว: in-memory ต่ออินสแตนซ์เดียว (ไม่ครอบคลุมหลาย instance พร้อมกันบน serverless แต่กัน
// เคส key หลุดแล้วมีคนดึงข้อมูลวนลูป หรือฝั่งพาร์ทเนอร์ตั้ง cron ถี่เกินไปโดยไม่ได้ตั้งใจ)
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 60;
const requestLog = new Map<number, number[]>();

function isRateLimited(keyId: number): boolean {
  const now = Date.now();
  const recent = (requestLog.get(keyId) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  requestLog.set(keyId, recent);
  return recent.length > RATE_LIMIT_MAX;
}

export type ExternalApiAuthResult =
  | { ok: true; keyId: number; name: string }
  | { ok: false; status: 401 | 403 | 429; error: string };

/**
 * ยืนยันตัวตนของระบบภายนอกที่เรียก /api/external/v1/* — คาดหวัง `Authorization: Bearer <key>`
 * ต้องมี scope ที่ endpoint นั้นต้องการอยู่ใน ExternalApiKey.scopes ด้วย ไม่ใช่แค่ key ใช้งานได้เฉยๆ
 *
 * อัปเดต lastUsedAt แบบ fire-and-forget (ไม่ await) — ไม่ควรทำให้ request ของพาร์ทเนอร์ช้าลงเพราะ
 * เขียน log ไม่ทัน
 */
export async function verifyExternalApiKey(
  request: NextRequest,
  requiredScope: ExternalApiScope
): Promise<ExternalApiAuthResult> {
  const auth = request.headers.get("authorization") ?? "";
  const match = auth.match(/^Bearer (.+)$/);
  if (!match) return { ok: false, status: 401, error: "ต้องใส่ Authorization: Bearer <api key>" };
  const rawKey = match[1].trim();
  if (!rawKey) return { ok: false, status: 401, error: "ต้องใส่ Authorization: Bearer <api key>" };

  const hash = hashExternalApiKey(rawKey);
  const record = await prisma.externalApiKey.findUnique({ where: { keyHash: hash } });
  // เทียบซ้ำแบบ timing-safe แม้ findUnique จะ match ด้วย index เป๊ะอยู่แล้วก็ตาม — กันเผื่อกรณี
  // แถวที่ hash ชนกันโดยบังเอิญ (ในทางปฏิบัติแทบเป็นไปไม่ได้ แต่ต้นทุนแทบเป็นศูนย์)
  if (!record || !timingSafeStringEqual(record.keyHash, hash)) {
    return { ok: false, status: 401, error: "api key ไม่ถูกต้อง" };
  }
  if (!record.isActive || record.revokedAt) {
    return { ok: false, status: 401, error: "api key นี้ถูกเพิกถอนแล้ว" };
  }
  if (!record.scopes.includes(requiredScope)) {
    return { ok: false, status: 403, error: `api key นี้ไม่มีสิทธิ์เข้าถึงข้อมูล "${requiredScope}"` };
  }
  if (isRateLimited(record.id)) {
    return { ok: false, status: 429, error: "เรียกบ่อยเกินไป กรุณาลองใหม่ภายหลัง" };
  }

  prisma.externalApiKey
    .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});

  return { ok: true, keyId: record.id, name: record.name };
}
