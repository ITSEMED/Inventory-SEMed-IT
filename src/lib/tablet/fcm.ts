import "server-only";
import crypto from "node:crypto";

/**
 * ส่งคำสั่งไปเครื่องแท็บเล็ตผ่าน Firebase Cloud Messaging (HTTP v1) — เรียกจากฝั่ง server เท่านั้น
 *
 * ไม่ใช้ SDK (`firebase-admin`) ตามแนวของโปรเจกต์ที่เรียก REST ตรง (เช่น Gemini) — ลดขนาด bundle/cold start ของ Vercel
 * ใช้ service account ลงนาม JWT (RS256) ด้วย node:crypto แล้วแลก access token จาก Google
 *
 * env: FIREBASE_SERVICE_ACCOUNT_JSON = เนื้อ JSON ของ service account (หรือ base64 ของมัน) · ไม่ตั้ง = ปิดการส่งคำสั่งทั้งหมด
 * (เปิดหน้า/เบิก-คืน/รับ check-in ได้ตามปกติ) — เหมือนที่ M365 และ web push ปิดเงียบเมื่อไม่ได้ตั้งค่า
 */

type ServiceAccount = { client_email: string; private_key: string; project_id: string; token_uri?: string };

function loadServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    const sa = JSON.parse(text) as Partial<ServiceAccount>;
    if (!sa.client_email || !sa.private_key || !sa.project_id) return null;
    // env ที่วางผ่านหน้าเว็บ Vercel มักเก็บ \n เป็นตัวอักษรสองตัว
    return { client_email: sa.client_email, private_key: sa.private_key.replace(/\\n/g, "\n"), project_id: sa.project_id, token_uri: sa.token_uri };
  } catch {
    return null;
  }
}

export function isFcmConfigured(): boolean {
  return loadServiceAccount() !== null;
}

const b64url = (v: Buffer | string) => Buffer.from(v).toString("base64url");

let cached: { token: string; expiresAt: number } | null = null;

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.expiresAt - 60 > now) return cached.token;
  const tokenUri = sa.token_uri ?? "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: tokenUri, iat: now, exp: now + 3600,
  }));
  const signature = crypto.createSign("RSA-SHA256").update(`${header}.${claims}`).sign(sa.private_key);
  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${b64url(signature)}` }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`ขอ access token จาก Google ไม่สำเร็จ (${res.status})`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: body.access_token, expiresAt: now + (body.expires_in ?? 3600) };
  return body.access_token;
}

export type FcmResult = { ok: true } | { ok: false; error: string; tokenInvalid?: boolean };

/** ส่ง data message (ค่าทุกตัวต้องเป็น string ตามข้อกำหนดของ FCM) ไปที่ token ของเครื่อง */
export async function sendFcmCommand(fcmToken: string, data: Record<string, string>): Promise<FcmResult> {
  const sa = loadServiceAccount();
  if (!sa) return { ok: false, error: "ยังไม่ได้ตั้งค่า FCM (FIREBASE_SERVICE_ACCOUNT_JSON) บนเซิร์ฟเวอร์ จึงยังส่งคำสั่งไปเครื่องไม่ได้" };
  try {
    const accessToken = await getAccessToken(sa);
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ message: { token: fcmToken, data, android: { priority: "HIGH" } } }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { ok: true };
    const text = await res.text().catch(() => "");
    // UNREGISTERED / NOT_FOUND = token หมดอายุ (ลบแอป/ล้างเครื่อง) — เครื่องต้อง register_token ใหม่
    const tokenInvalid = res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(text);
    return { ok: false, tokenInvalid, error: tokenInvalid ? "เครื่องนี้ไม่ตอบรับ (token หมดอายุ) — เปิดแอปบนเครื่องเพื่อลงทะเบียนใหม่" : `FCM ปฏิเสธคำสั่ง (${res.status})` };
  } catch (e) {
    return { ok: false, error: `ส่งคำสั่งไม่สำเร็จ: ${(e as Error).message}` };
  }
}
