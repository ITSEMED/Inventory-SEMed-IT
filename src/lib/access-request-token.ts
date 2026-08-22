/**
 * ลิงก์อนุมัติเฉพาะกิจ (magic link) — สำหรับผู้บังคับบัญชา/กรรมการผู้จัดการที่ไม่มีบัญชีเข้าระบบ
 * หรือไม่ค่อยเข้าออฟฟิศ ส่งผ่าน LINE ได้โดยไม่ต้องล็อกอิน
 *
 * เก็บเฉพาะแฮชของโทเคนใน DB (ดู hashAccessToken ใน access-request-token-server.ts) — หลุด DB
 * แล้วอนุมัติแทนไม่ได้ แนวเดียวกับลิงก์รีเซ็ตรหัสผ่าน ไม่ใช่แนว track-token.ts ที่เป็นรหัสอ่านอย่างเดียว
 *
 * ไฟล์นี้ client-safe (ไม่ import node:crypto) — ฟังก์ชันสุ่ม/แฮชโทเคนอยู่ที่
 * access-request-token-server.ts แยกต่างหาก (แบบเดียวกับ track-token.ts / track-token-server.ts)
 */
export const ACCESS_TOKEN_TTL_DAYS = 7;

export type AccessTokenState = "valid" | "expired" | "used" | "revoked";

export type AccessTokenLike = {
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
};

/** revoked ชนะทุกอย่าง (แม้ใช้ไปแล้ว) · used ชนะ expired (ใช้ไปแล้วคือใช้ไปแล้ว ไม่ว่าจะหมดอายุยัง) */
export function tokenState(token: AccessTokenLike, now: Date): AccessTokenState {
  if (token.revokedAt) return "revoked";
  if (token.usedAt) return "used";
  if (token.expiresAt.getTime() <= now.getTime()) return "expired";
  return "valid";
}

export function accessApprovalUrl(baseUrl: string, rawToken: string): string {
  return `${baseUrl.replace(/\/$/, "")}/approve-access/${rawToken}`;
}
