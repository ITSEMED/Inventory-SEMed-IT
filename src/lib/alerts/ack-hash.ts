import { createHash } from "node:crypto";

/**
 * ลายนิ้วมือของเงื่อนไขที่ทำให้เตือน — ต่อประกันแล้ว/เลื่อน ETA แล้ว ค่านี้เปลี่ยน ack เดิมหมดผลทันที
 * ผู้เรียกเป็นคนกำหนดว่าอะไรคือ "เงื่อนไขของใบนี้" (ดู conditionParts ใน src/lib/alerts.ts)
 *
 * แยกออกจาก ack-key.ts เพราะไฟล์นี้ใช้ `node:crypto` ซึ่ง bundle ฝั่ง client ไม่ได้
 * (กล่องพักการแจ้งเตือนเป็น "use client" และ import ack-key.ts) — บั๊กจริงที่ `npm run build` จับได้
 */
export function conditionHash(parts: string): string {
  return createHash("sha256").update(parts).digest("hex");
}
