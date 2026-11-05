import "server-only";
import { createHash, randomInt } from "node:crypto";
import { SIGNUP_KEY_ALPHABET, SIGNUP_KEY_LEN } from "./signup-key.pure";

/** key ใหม่ 12 ตัว (Crockford base32 ≈ 60 บิต) — ยังไม่ใส่ขีด */
export function generateSignupKey(): string {
  let s = "";
  for (let i = 0; i < SIGNUP_KEY_LEN; i++) s += SIGNUP_KEY_ALPHABET[randomInt(SIGNUP_KEY_ALPHABET.length)];
  return s;
}

/** sha256 hex ของ key ที่ normalize แล้ว (normalizeSignupKey) */
export function hashSignupKey(normalized: string): string {
  return createHash("sha256").update(`signup:${normalized}`).digest("hex");
}
