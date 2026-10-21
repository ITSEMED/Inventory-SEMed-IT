import "server-only";
import crypto from "crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/client-ip";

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
  | { ok: false; status: 401 | 403 | 429; error: string; /** รู้ตัว key แล้ว (เช่น 403/429/ถูกเพิกถอน) — ไว้ลง log ว่าใครโดน */ keyId?: number };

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
    return { ok: false, status: 401, error: "api key นี้ถูกเพิกถอนแล้ว", keyId: record.id };
  }
  if (!record.scopes.includes(requiredScope)) {
    return { ok: false, status: 403, error: `api key นี้ไม่มีสิทธิ์เข้าถึงข้อมูล "${requiredScope}"`, keyId: record.id };
  }
  if (isRateLimited(record.id)) {
    return { ok: false, status: 429, error: "เรียกบ่อยเกินไป กรุณาลองใหม่ภายหลัง", keyId: record.id };
  }

  // best-effort หลังส่ง response — promise ลอยๆ ถูก Vercel ตัดทิ้งได้ ต้องห่อ after()
  after(() => prisma.externalApiKey
    .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
    .then(() => undefined, () => undefined));

  return { ok: true, keyId: record.id, name: record.name };
}

const UNAUTH_LOG_MAX_PER_MIN = 30;
let unauthLogWindowStart = 0;
let unauthLogCount = 0;
function allowUnauthLog(): boolean {
  const now = Date.now();
  if (now - unauthLogWindowStart > 60_000) { unauthLogWindowStart = now; unauthLogCount = 0; }
  unauthLogCount += 1;
  return unauthLogCount <= UNAUTH_LOG_MAX_PER_MIN;
}

/** อายุการเก็บ log การเรียก API (วัน) — runStorageGc ล้างของที่เก่ากว่านี้ */
export const EXTERNAL_API_CALL_RETENTION_DAYS = 90;

/**
 * ครอบ handler ของ /api/external/v1/* — ยืนยัน key → รัน handler → บันทึกการเรียก (AK3)
 * helper verifyExternalApiKey เดี่ยว ๆ มองไม่เห็นสถานะ/เวลาตอบ จึงต้องครอบทั้ง handler
 * เขียน log ด้วย after() (Vercel รอให้เสร็จโดยไม่ทำให้พาร์ทเนอร์ช้า) และกลืน error ทั้งหมด —
 * log พังต้องไม่ทำให้ API ล่ม
 */
export function withExternalApi(
  scope: ExternalApiScope,
  handler: (request: NextRequest) => Promise<NextResponse>,
): (request: NextRequest) => Promise<NextResponse> {
  return async (request) => {
    const started = Date.now();
    const auth = await verifyExternalApiKey(request, scope);
    let res: NextResponse;
    if (!auth.ok) {
      res = NextResponse.json({ error: auth.error }, { status: auth.status });
    } else {
      try {
        res = await handler(request);
      } catch (e) {
        console.error("external api handler failed:", (e as Error).message);
        res = NextResponse.json({ error: "เกิดข้อผิดพลาดภายในระบบ" }, { status: 500 });
      }
    }
    const keyId = auth.ok ? auth.keyId : auth.keyId ?? null;
    // ตัวซ้ายสุดของ x-forwarded-for ผู้เรียกปลอมเองได้ — ใช้ตัวกลางที่อ่าน x-real-ip/ตัวขวาสุดแทน
    const ipRaw = getClientIp(request.headers);
    const ip = ipRaw === "unknown" ? null : ipRaw;
    const entry = {
      keyId,
      method: request.method.slice(0, 8),
      path: request.nextUrl.pathname.slice(0, 120),
      status: res.status,
      durationMs: Date.now() - started,
      ip: ip ? ip.slice(0, 64) : null,
    };
    // ไม่มี key / key ผิด (keyId = null) ใครก็ยิงได้โดยไม่ต้องล็อกอิน — จำกัดจำนวนแถวที่เขียนต่อนาที กัน log โตไม่จำกัด
    if (keyId == null && !allowUnauthLog()) return res;
    after(async () => {
      try { await prisma.externalApiCall.create({ data: entry }); } catch (e) { console.error("external api call log failed:", (e as Error).message); }
    });
    return res;
  };
}
