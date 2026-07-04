/**
 * App-layer AES-256-GCM encryption for sensitive fields.
 * Prisma has no native column encryption, so we encrypt before write and
 * decrypt on demand (see revealSecret server action).
 *
 * Payload format: v1:<base64 iv>:<base64 authTag>:<base64 ciphertext>
 * The "v1:" prefix doubles as an isEncrypted() marker so backfills are idempotent
 * and legacy plaintext rows are left untouched.
 */
import crypto from "crypto";

const PREFIX = "v1";
const ALGO = "aes-256-gcm";

/** Derive a stable 32-byte key from ENCRYPTION_KEY (any length passphrase). */
function getKey(): Buffer {
  const secret = process.env.ENCRYPTION_KEY;
  if (!secret) throw new Error("ENCRYPTION_KEY is not set");
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

/** True if the string is a value produced by encrypt(). */
export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(PREFIX + ":");
}

/** Encrypt plaintext → payload string. Empty/null passes through unchanged. */
export function encrypt(plain: string | null | undefined): string | null {
  if (plain == null || plain === "") return plain ?? null;
  if (isEncrypted(plain)) return plain; // idempotent
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, getKey(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

/** Decrypt payload → plaintext. Non-encrypted input is returned as-is (legacy). */
export function decrypt(payload: string | null | undefined): string | null {
  if (payload == null || payload === "") return payload ?? null;
  if (!isEncrypted(payload)) return payload; // legacy plaintext
  const [, ivB64, tagB64, dataB64] = payload.split(":");
  if (!ivB64 || !tagB64 || !dataB64) return payload;
  const decipher = crypto.createDecipheriv(ALGO, getKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const dec = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
  return dec.toString("utf8");
}

/** Mask a secret for display: keep length signal only. */
export function maskSecret(value: string | null | undefined): string {
  if (!value) return "-";
  return "••••••••";
}
