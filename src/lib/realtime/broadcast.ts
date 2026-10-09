import { after } from "next/server";
import { channelName, REFRESH_EVENT, type RefreshTopic } from "./topics";

/**
 * ยิงสัญญาณหลังส่ง response แล้ว — ตัวที่ server action / route handler ควรเรียก
 *
 * ต้องผ่าน `after()` เหตุผลเดียวกับ Discord/web push: ยิงแบบ fire-and-forget เฉย ๆ Vercel ตัดทิ้งหลังส่ง
 * response ส่วน `await` ตรง ๆ จะถ่วงปุ่มที่ผู้ใช้กดอยู่ · **เรียกหลัง `updateTag`/`revalidateTag` เสมอ**
 * (ปลายทางได้สัญญาณแล้วดึงหน้าใหม่ทันที ถ้าแคชยังไม่ถูกล้างจะได้ข้อมูลเก่ากลับไป)
 * นอก request scope (เทสต์, สคริปต์) `after()` โยน error — ถอยไปยิงตรง ๆ แทน
 */
export function scheduleRefresh(topics: RefreshTopic | RefreshTopic[]): void {
  try {
    after(() => broadcastRefresh(topics));
  } catch {
    void broadcastRefresh(topics);
  }
}

/**
 * ยิงสัญญาณ "ข้อมูลหัวข้อนี้เปลี่ยนแล้ว" ให้เบราว์เซอร์ทุกเครื่องที่เปิดหน้าเกี่ยวข้องค้างอยู่
 *
 * **ไม่ใช่ไฟล์ "use server"** — เป็น library helper ธรรมดาที่ให้ server action เรียกหลังเขียน DB เสร็จ
 * (แพตเทิร์นเดียวกับ `repair-parts-cost.ts` ดูเหตุผลใน handoff 2569-08-29: export จากไฟล์ "use server"
 * โดยไม่มี guard = กลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้โดยไม่ผ่าน auth)
 *
 * ใช้ HTTP endpoint ของ Realtime ไม่ใช่ WebSocket — server action บน Vercel เป็น serverless ที่จบเป็น
 * ครั้ง ๆ การเปิด/ปิด socket ต่อการเรียกหนึ่งครั้งแพงและช้ากว่ายิง POST ครั้งเดียวมาก
 *
 * payload เป็นก้อนเปล่าโดยเจตนา ไม่ใส่ id/ชื่อ/สถานะใด ๆ ลงไป — ดูเหตุผลเต็มใน `topics.ts`
 * ปลายทางแค่ต้องรู้ว่า "ไปโหลดใหม่เถอะ" แล้วไป fetch ผ่านทางที่ผ่าน auth ตามปกติ
 *
 * **ห้าม throw ออกไปหา caller เด็ดขาด** — งานหลัก (เขียน DB) สำเร็จไปแล้วตอนถูกเรียก ถ้า Realtime ล่ม
 * หรือยังไม่ได้ตั้งค่า env ผลลัพธ์ที่ถูกต้องคือ "ผู้ใช้ต้องกด F5 เอง" ไม่ใช่ "บันทึกคำร้องไม่สำเร็จ"
 */
export async function broadcastRefresh(topics: RefreshTopic | RefreshTopic[]): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return; // ยังไม่ตั้งค่า = ปิดฟีเจอร์เงียบ ๆ (เหมือน isGraphConfigured ของ M365)

  const list = Array.isArray(topics) ? topics : [topics];
  if (list.length === 0) return;

  try {
    // ตัดทิ้งถ้าช้าเกิน 3 วิ — ปล่อยให้ค้างจะไปถ่วง response ของ action ที่ผู้ใช้กำลังรออยู่
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        messages: list.map((t) => ({
          topic: channelName(t),
          event: REFRESH_EVENT,
          payload: {},
          private: false,
        })),
      }),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!res.ok) {
      // log ไว้ให้ตามเจอ แต่ไม่โยนต่อ — ดูหมายเหตุ "ห้าม throw" ด้านบน
      console.warn(`[realtime] broadcast ไม่สำเร็จ (${res.status}) topics=${list.join(",")}`);
    }
  } catch (e) {
    console.warn("[realtime] broadcast ล้มเหลว:", e instanceof Error ? e.message : e);
  }
}
