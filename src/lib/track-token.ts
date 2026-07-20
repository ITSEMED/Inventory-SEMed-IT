import { randomBytes } from "node:crypto";

/**
 * รหัสติดตามคำร้องสำหรับผู้แจ้ง — ใช้แทนเลขคำร้องที่เดาได้
 *
 * ชุดอักษร Crockford base32: ตัด I L O U ออก
 *   - I, L ตัดเพราะสับสนกับ 1 · O ตัดเพราะสับสนกับ 0
 *   - U ตัดเพื่อลดโอกาสสุ่มได้คำหยาบ
 * 32^8 ≈ 1.1 x 10^12 แบบ — ถึงมีคำร้องหมื่นใบ โอกาสสุ่มถูกคือ 1 ใน 100 ล้าน
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const TRACK_TOKEN_LENGTH = 8;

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

/** รับ input จากผู้ใช้ที่อาจพิมพ์ตัวเล็ก ใส่ขีด หรือพิมพ์ O แทน 0 */
export function normalizeTrackToken(input: string): string {
  const mapped = input.toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
  let out = "";
  for (const ch of mapped) {
    if (ALPHABET.includes(ch)) out += ch;
    if (out.length === TRACK_TOKEN_LENGTH) break;
  }
  return out;
}

/** แสดงผลคั่นขีดให้อ่าน/จดง่าย — เก็บใน DB ยังเป็น 8 ตัวติดกัน */
export function formatTrackToken(token: string): string {
  return token.length === TRACK_TOKEN_LENGTH ? `${token.slice(0, 4)}-${token.slice(4)}` : token;
}
