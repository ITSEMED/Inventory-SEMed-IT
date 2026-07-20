import { randomBytes } from "node:crypto";
import { TRACK_TOKEN_LENGTH } from "@/lib/track-token";

/**
 * รหัสติดตามคำร้องสำหรับผู้แจ้ง — ใช้แทนเลขคำร้องที่เดาได้
 *
 * ชุดอักษร Crockford base32: ตัด I L O U ออก
 *   - I, L ตัดเพราะสับสนกับ 1 · O ตัดเพราะสับสนกับ 0
 *   - U ตัดเพื่อลดโอกาสสุ่มได้คำหยาบ
 * 32^8 ≈ 1.1 x 10^12 แบบ — ถึงมีคำร้องหมื่นใบ โอกาสสุ่มถูกคือ 1 ใน 100 ล้าน
 *
 * แยกไฟล์นี้ออกจาก `track-token.ts` เพราะใช้ `node:crypto` — ต้องเป็น server-only
 * (client component เช่น track-lookup.tsx/report-form.tsx import แค่ normalizeTrackToken/
 * formatTrackToken/TRACK_TOKEN_LENGTH จาก track-token.ts เท่านั้น ถ้ารวมไฟล์เดียวกัน
 * webpack จะพยายาม bundle node:crypto ลง client bundle แล้ว build fail)
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * NB: ไม่ต้องทำ rejection sampling เพราะ 256 หารด้วย 32 ลงตัว
 * `byte % 32` จึงกระจายเท่ากันทุกค่าอยู่แล้ว (ไม่ใช่ modulo bias ที่มองข้าม)
 */
export function generateTrackToken(): string {
  const buf = randomBytes(TRACK_TOKEN_LENGTH);
  let out = "";
  for (const b of buf) out += ALPHABET[b % ALPHABET.length];
  return out;
}
