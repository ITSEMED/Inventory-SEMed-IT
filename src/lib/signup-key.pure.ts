/**
 * Key สมัครเป็นผู้ใช้ผ่านหน้าลับ /join — ส่วนที่ไม่แตะ DB/crypto (ใช้ได้ทั้ง client และ server)
 * การออก key + sha256 อยู่ที่ signup-key-server.ts · แบบหน้าจอ: docs/mockups/signup-key.html
 */

/** อักษร Crockford base32 (ไม่มี I L O U — อ่านผิดง่าย) */
export const SIGNUP_KEY_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const SIGNUP_KEY_LEN = 12;
/** ตัวเลือกอายุ key (วัน) ในหน้าต่างออก key — ค่าเริ่มต้น 7 */
export const SIGNUP_KEY_DAYS = [1, 3, 7, 14] as const;
export const SIGNUP_KEY_DEFAULT_DAYS = 7;
/** โดเมนอีเมลที่สมัครได้ */
export const SIGNUP_EMAIL_DOMAIN = "semed.co.th";

/** ค่าที่ผู้ใช้พิมพ์ → 12 ตัวล้วน (ตัดขีด/ช่องว่าง, ตัวพิมพ์ใหญ่, O→0, I/L→1 ตาม Crockford) · ผิดรูป = null */
export function normalizeSignupKey(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== SIGNUP_KEY_LEN) return null;
  for (const ch of s) if (!SIGNUP_KEY_ALPHABET.includes(ch)) return null;
  return s;
}

/** 12 ตัว → XXXX-XXXX-XXXX */
export function formatSignupKey(raw: string): string {
  return raw.match(/.{1,4}/g)?.join("-") ?? raw;
}

export type SignupKeyStatus = "waiting" | "used" | "expired" | "revoked";

export function signupKeyStatus(k: { usedAt: Date | string | null; revokedAt: Date | string | null; expiresAt: Date | string }, nowMs: number): SignupKeyStatus {
  if (k.usedAt) return "used";
  if (k.revokedAt) return "revoked";
  if (new Date(k.expiresAt).getTime() <= nowMs) return "expired";
  return "waiting";
}

export function isCompanyEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(e) && e.endsWith(`@${SIGNUP_EMAIL_DOMAIN}`);
}
