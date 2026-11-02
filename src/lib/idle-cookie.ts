/**
 * คุกกี้ "ใช้งานล่าสุด" ที่ server เป็นคนออกและเซ็นลายเซ็น (ผลตรวจ 2569-10-20 P3 — ช่วง 9)
 *
 * เดิมเบราว์เซอร์เขียนคุกกี้ last_activity เอง และ proxy เชื่อค่าในนั้นตรง ๆ → ลบคุกกี้หรือแก้ตัวเลขเอง = ไม่มีวันหมดเวลา
 * ตอนนี้: proxy เขียนคุกกี้ httpOnly ค่า "<เวลา>.<ลายเซ็น>" ลายเซ็น HMAC ผูกกับ session_id ของ JWT
 * (คุกกี้ของ session อื่นเอามาใช้แทนไม่ได้) · ฝั่งเบราว์เซอร์ต่อเวลาได้ทางเดียวคือส่งคำขอผ่าน proxy
 * (เปลี่ยนหน้า หรือ POST /api/session/ping ตอนขยับเมาส์/พิมพ์ — idle-logout.tsx)
 *
 * ไม่มีคุกกี้ที่ใช้ได้ → นับจากเวลาล็อกอินใน JWT (claim amr) แทน "เพิ่งเข้าใหม่" — ลบคุกกี้ทิ้งจึงยืดได้ไม่เกินเวลาหลังล็อกอิน
 * ใช้ Web Crypto ล้วน (เรียกใน proxy ได้) · ไม่มี ENCRYPTION_KEY (เครื่อง dev ที่ยังไม่ตั้ง) = ปิดการตรวจ idle ฝั่ง server
 */
import { IDLE_TIMEOUT_MS, REMEMBER_TIMEOUT_MS } from "@/lib/session-config";

export const IDLE_COOKIE = "idle_at";
/** คุกกี้ "จดจำฉัน" — ค่าเป็นลายเซ็นของ session_id จึงใช้ได้เฉพาะ session ที่ล็อกอินพร้อมเปิดสวิตช์ · เข้าด้วย SSO หรือบัญชีอื่น = ใช้ไม่ได้ เหลือ 9 ชม. ตามปกติ */
export const REMEMBER_COOKIE = "remember_me";
/** proxy บอกหน้าเว็บว่า session นี้จดจำไว้ — ลบทิ้งทุกคำขอก่อนตั้งเอง เหมือน header ตัวตน · ค่านี้คุมแค่หน้าเตือนฝั่งเบราว์เซอร์ การตัดสินจริงอยู่ที่ proxy */
export const REMEMBERED_HEADER = "x-session-remembered";
/** คุกกี้เดิมที่ client เขียนเอง — proxy ลบทิ้งเมื่อเจอ */
export const LEGACY_IDLE_COOKIE = "last_activity";

/**
 * ระยะผ่อนผันฝั่ง server — เบราว์เซอร์ ping อย่างมากทุก 60 วิ (idle-logout.tsx: PING_THROTTLE_MS) และ proxy เขียนคุกกี้ใหม่
 * อย่างมากทุก 20 วิ เวลาในคุกกี้จึงช้ากว่าการใช้งานจริงได้ถึง ~80 วิ — ไม่เผื่อไว้ คนที่กด "อยู่ต่อ" ตอนวินาทีท้าย ๆ
 * จะถูก proxy เด้งออกก่อนนาฬิกาฝั่งเบราว์เซอร์
 */
export const IDLE_SERVER_GRACE_MS = 3 * 60 * 1000;

export const IDLE_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  // อายุคุกกี้ต้องยาวกว่าเวลา idle เสมอ — คุกกี้หายก่อนครบเวลา = ถอยไปนับจากเวลาล็อกอิน (เข้มกว่า ไม่ใช่หลวมกว่า)
  maxAge: Math.ceil(IDLE_TIMEOUT_MS / 1000) * 2,
};

/** คุกกี้ idle ของ session ที่จดจำไว้ — กติกาอายุเดียวกับด้านบน */
export const REMEMBERED_IDLE_COOKIE_OPTIONS = { ...IDLE_COOKIE_OPTIONS, maxAge: Math.ceil(REMEMBER_TIMEOUT_MS / 1000) * 2 };

/** อายุ 400 วัน (เพดานของเบราว์เซอร์) — ไม่ต่ออายุระหว่างใช้งาน แต่ต้องไม่หมดก่อน session · session จบแล้วคุกกี้นี้ใช้ต่อไม่ได้เพราะผูก session_id */
export const REMEMBER_COOKIE_OPTIONS = { ...IDLE_COOKIE_OPTIONS, maxAge: 400 * 24 * 60 * 60 };

const enc = new TextEncoder();
let keyPromise: Promise<CryptoKey> | null = null;

function hmacKey(): Promise<CryptoKey> | null {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) return null;
  keyPromise ??= crypto.subtle.importKey("raw", enc.encode(`idle-cookie:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return keyPromise;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sign(sessionId: string, ts: number): Promise<string | null> {
  const key = hmacKey();
  if (!key) return null;
  return toHex(await crypto.subtle.sign("HMAC", await key, enc.encode(`${sessionId}.${ts}`)));
}

export function idleCheckEnabled(): boolean {
  return !!process.env.ENCRYPTION_KEY;
}

/** ค่าคุกกี้ใหม่สำหรับเวลา ts — null = ไม่มีกุญแจ */
export async function makeIdleCookie(sessionId: string, ts: number): Promise<string | null> {
  const sig = await sign(sessionId, ts);
  return sig ? `${ts}.${sig}` : null;
}

/** เวลาในคุกกี้ถ้าลายเซ็นถูกและเป็นของ session นี้ · อย่างอื่นทั้งหมด = null */
export async function readIdleCookie(value: string | undefined, sessionId: string, now: number): Promise<number | null> {
  if (!value) return null;
  const m = /^(\d{10,16})\.([0-9a-f]{64})$/.exec(value);
  if (!m) return null;
  const ts = Number(m[1]);
  if (!Number.isSafeInteger(ts) || ts > now + 60_000) return null; // เวลาในอนาคต = ปลอม/นาฬิกาเพี้ยน
  const expected = await sign(sessionId, ts);
  if (!expected) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ m[2].charCodeAt(i);
  return diff === 0 ? ts : null;
}

async function signRemember(sessionId: string): Promise<string | null> {
  const key = hmacKey();
  if (!key) return null;
  return toHex(await crypto.subtle.sign("HMAC", await key, enc.encode(`remember:${sessionId}`)));
}

/** ค่าคุกกี้จดจำฉันของ session นี้ — null = ไม่มีกุญแจ */
export function makeRememberCookie(sessionId: string): Promise<string | null> {
  return signRemember(sessionId);
}

/** true เฉพาะคุกกี้ที่ออกให้ session นี้จริง */
export async function isRemembered(value: string | undefined, sessionId: string): Promise<boolean> {
  if (!value || !/^[0-9a-f]{64}$/.test(value)) return false;
  const expected = await signRemember(sessionId);
  if (!expected) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ value.charCodeAt(i);
  return diff === 0;
}

/** session_id ที่ proxy กับ signIn() ใช้ตรงกัน */
export function sessionIdFromClaims(claims: Record<string, unknown>): string {
  return String(claims.session_id ?? claims.sub ?? "");
}

/**
 * เวลาล็อกอินจาก claim ของ Supabase JWT — amr = [{ method, timestamp (วินาที) }] ของการยืนยันตัวตนแต่ละครั้ง
 * ไม่มี amr → ใช้ iat (เวลาออก token ซึ่ง refresh ทุกชั่วโมง หลวมกว่า แต่ไม่ล็อกคนออกจากระบบถาวรถ้ารูปแบบ claim เปลี่ยน)
 */
export function loginTimeMs(claims: Record<string, unknown>): number | null {
  const amr = claims.amr;
  if (Array.isArray(amr)) {
    const ts = amr
      .map((a) => (a && typeof a === "object" ? Number((a as { timestamp?: unknown }).timestamp) : NaN))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (ts.length) return Math.max(...ts) * 1000;
  }
  const iat = Number(claims.iat);
  return Number.isFinite(iat) && iat > 0 ? iat * 1000 : null;
}

export type IdleDecision = { kind: "expired" } | { kind: "ok"; refresh: boolean };

/**
 * ตัดสินจากเวลาในคุกกี้ (ถ้าใช้ได้) หรือเวลาล็อกอิน — แยกเป็นฟังก์ชันล้วนให้เทสต์ได้
 * refresh = ควรเขียนคุกกี้ใหม่ (ไม่มี/ใช้ไม่ได้ หรือเก่ากว่า throttle)
 */
export function decideIdle(opts: { cookieTs: number | null; loginAt: number | null; now: number; throttleMs: number; timeoutMs?: number }): IdleDecision {
  const { cookieTs, loginAt, now, throttleMs, timeoutMs = IDLE_TIMEOUT_MS } = opts;
  const limit = timeoutMs + IDLE_SERVER_GRACE_MS;
  const last = cookieTs ?? loginAt;
  if (last === null) return { kind: "ok", refresh: true }; // ไม่มีอะไรให้อ้างเลย — ไม่ล็อกคนออก แต่เริ่มนาฬิกาจากตอนนี้
  if (now - last > limit) return { kind: "expired" };
  return { kind: "ok", refresh: cookieTs === null || now - cookieTs > throttleMs };
}
