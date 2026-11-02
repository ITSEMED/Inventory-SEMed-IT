/**
 * ระยะ idle timeout ก่อนถูกเด้งออกจากระบบ — ใช้ร่วมกันระหว่าง 2 ที่ที่ตรวจ idle คนละชั้น:
 * - src/middleware.ts (server, backstop สุดท้าย บังคับ signOut จริงเมื่อเกิน)
 * - src/components/layout/idle-logout.tsx (client, เตือนล่วงหน้า 60 วิ ก่อนเด้ง)
 * เดิมประกาศแยกไฟล์คนละค่าคงที่ — ถ้าแก้ฝั่งเดียวจะไม่ sync กัน (server/client เด้งคนละเวลา)
 */
export const IDLE_TIMEOUT_MS = 9 * 60 * 60 * 1000;

/** ระยะ idle ของ session ที่เปิด "จดจำฉัน" ตอนล็อกอิน — ตรวจฝั่ง server เท่านั้น (ดูเหตุผลใน idle-logout.tsx) */
export const REMEMBER_DAYS = 30;
export const REMEMBER_TIMEOUT_MS = REMEMBER_DAYS * 24 * 60 * 60 * 1000;
