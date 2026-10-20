/**
 * ลายเซ็นของ header x-user-email ที่ proxy ใส่ให้หลังตรวจ JWT แล้ว
 *
 * proxy ไม่ได้รันกับทุก path — matcher ข้าม path ที่ลงท้ายเหมือนไฟล์สแตติก (.png/.pdf/...) และ dynamic route
 * รับค่าแบบนั้นได้ (เช่น /assets/item/x.png) → header ที่ client ปลอมส่งมาเองหลุดถึง getOperator() ได้
 * จึงห้ามเชื่อ header เปล่า ๆ: getOperator() เชื่อเฉพาะเมื่อ HMAC ตรง (คนนอกไม่มี ENCRYPTION_KEY ปลอมไม่ได้)
 * ใช้ Web Crypto เพื่อให้เรียกได้ทั้งใน proxy และฝั่ง server ปกติ
 */
export const USER_EMAIL_HEADER = "x-user-email";
export const USER_EMAIL_SIG_HEADER = "x-user-email-sig";

const enc = new TextEncoder();
let keyPromise: Promise<CryptoKey> | null = null;

function hmacKey(): Promise<CryptoKey> | null {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) return null;
  keyPromise ??= crypto.subtle.importKey("raw", enc.encode(`x-user-email:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return keyPromise;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** null = ไม่มี ENCRYPTION_KEY → ไม่ส่งลายเซ็น (getOperator จะไปตรวจ session เองแทน) */
export async function signUserEmail(email: string): Promise<string | null> {
  const key = hmacKey();
  if (!key) return null;
  return toHex(await crypto.subtle.sign("HMAC", await key, enc.encode(email)));
}

export async function verifyUserEmail(email: string, sig: string | null): Promise<boolean> {
  if (!sig) return false;
  const expected = await signUserEmail(email);
  if (!expected || expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}
