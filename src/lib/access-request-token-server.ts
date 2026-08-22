import { createHash, randomBytes } from "node:crypto";

/**
 * แยกจาก access-request-token.ts เพราะใช้ node:crypto — ต้องเป็น server-only (client component
 * ที่ import แค่ tokenState/accessApprovalUrl ต้องไม่ลาก node:crypto เข้า client bundle)
 *
 * โทเคนแรงกว่า trackToken โดยตั้งใจ — trackToken (8 ตัว Crockford base32) ออกแบบมาให้คนพิมพ์เอง
 * เพื่อ "ดูสถานะ" อย่างเดียว ส่วนโทเคนนี้ใช้ "อนุมัติ" ได้เลยเมื่อเปิดลิงก์ จึงต้องเดายากกว่ามาก —
 * 32 ไบต์สุ่ม เข้ารหัส base64url (~256 บิต เดาไม่ได้ในทางปฏิบัติ) ไม่มีใครพิมพ์เอง เปิดจากลิงก์เท่านั้น
 */
export function generateAccessApprovalToken(): string {
  return randomBytes(32).toString("base64url");
}

/** เก็บเฉพาะแฮชนี้ใน AccessApprovalToken.tokenHash — หลุด DB แล้วอนุมัติแทนไม่ได้ */
export function hashAccessToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}
