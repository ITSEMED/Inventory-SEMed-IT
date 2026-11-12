/**
 * ชื่อ "หัวข้อ" ของสัญญาณรีเฟรชแบบเรียลไทม์ — แหล่งความจริงเดียว ทั้งฝั่ง server ที่ยิงและ client ที่ฟัง
 *
 * ## ทำไมใช้ Broadcast ไม่ใช่ postgres_changes
 *
 * ทางที่ตรงไปตรงมากว่าคือให้เบราว์เซอร์ฟัง `postgres_changes` ของตาราง `repair_requests` ตรง ๆ
 * **แต่ทำไม่ได้กับโปรเจกต์นี้** เพราะไม่มี RLS สักนโยบายเดียวในฐานข้อมูล (ทุกอย่างเข้าผ่าน Prisma
 * ด้วย connection ตรง จึงไม่เคยต้องใช้ RLS) — Supabase Realtime ใช้ RLS เป็นตัวกรองว่าใครมีสิทธิ์
 * รับ event ไหน พอไม่มีนโยบายเลย เนื้อหาแถวเต็ม ๆ (ชื่อผู้แจ้ง/แผนก/รายละเอียดปัญหา/เบอร์โทร) จะถูก
 * สตรีมให้ทุกคนที่ถือ `NEXT_PUBLIC_SUPABASE_ANON_KEY` ซึ่งอยู่ใน bundle ฝั่งเบราว์เซอร์ = สาธารณะ
 *
 * ทางแก้ตรง ๆ คือเปิด RLS บนตารางแล้วเขียนนโยบายให้ `authenticated` — แต่ถ้า role ที่ `DATABASE_URL`
 * ใช้ไม่ได้เป็นเจ้าของตาราง (หรือไม่มี BYPASSRLS) การเปิด RLS จะทำให้ **อ่าน-เขียนพังทั้งตารางบน
 * production ทันที** ความเสี่ยงไม่คุ้มกับสิ่งที่ได้ เพราะสิ่งที่เราต้องการจริง ๆ คือแค่ "สัญญาณเตะ"
 * ให้หน้าเว็บไป fetch ข้อมูลใหม่เอง ไม่ได้ต้องการตัวข้อมูลจากช่องทางนี้เลย
 *
 * Broadcast จึงตอบโจทย์กว่า: payload เป็นก้อนเปล่า ไม่มีข้อมูลแถวติดไปแม้แต่ฟิลด์เดียว ต่อให้มีคน
 * เอา anon key ไป subscribe ก็ได้แค่รู้ว่า "มีอะไรบางอย่างเปลี่ยน" ซึ่งไม่ใช่ข้อมูลความลับ
 * ตัวข้อมูลจริงยังไปทาง RSC ที่ผ่าน `proxy.ts` + `requireAuth()` เหมือนเดิมทุกประการ
 */

/** หัวข้อที่ยิง/ฟังได้ — เพิ่มใหม่ต้องเพิ่มที่นี่ที่เดียว */
export type RefreshTopic = "repair-requests" | "repair-tickets" | "design-requests" | "ip-scanner" | "signage" | "service-monitor";

/**
 * ชื่อ channel จริงบน Supabase Realtime
 *
 * มี prefix `semed:` กันชนกับ channel ของโปรเจกต์อื่นที่อาจใช้ Supabase instance เดียวกัน
 * (บัญชี free tier แชร์ instance ข้ามโปรเจกต์ได้)
 */
export function channelName(topic: RefreshTopic): string {
  return `semed:${topic}`;
}

/** ชื่อ event ในช่อง — ตัวเดียวพอ ไม่ต้องแยกชนิดการเปลี่ยนแปลง เพราะปลายทางรีเฟรชทั้งหน้าอยู่แล้ว */
export const REFRESH_EVENT = "refresh";
