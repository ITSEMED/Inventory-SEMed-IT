/**
 * ระยะ idle timeout ก่อนถูกเด้งออกจากระบบ — ใช้ร่วมกันระหว่าง 2 ที่ที่ตรวจ idle คนละชั้น:
 * - src/middleware.ts (server, backstop สุดท้าย บังคับ signOut จริงเมื่อเกิน)
 * - src/components/layout/idle-logout.tsx (client, เตือนล่วงหน้า 60 วิ ก่อนเด้ง)
 * เดิมประกาศแยกไฟล์คนละค่าคงที่ — ถ้าแก้ฝั่งเดียวจะไม่ sync กัน (server/client เด้งคนละเวลา)
 */
// TEMP (2026-08-06) — ขยายจาก 15 นาทีชั่วคราวระหว่างที่ Claude ตรวจ/แก้ responsive audit บน production
// ต้องแก้กลับเป็น 15 * 60 * 1000 แล้ว deploy ซ้ำก่อนปิดงานเซสชันนี้ — ห้ามลืม อย่าปล่อยให้ค่านี้ค้างถาวร
export const IDLE_TIMEOUT_MS = 4 * 60 * 60 * 1000;
