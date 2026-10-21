import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";

/**
 * Render-time helpers for signed URLs (use in server components).
 * Kept separate from the "use server" action layer so these are NOT exposed
 * as client-callable server actions.
 */
const TTL = 60 * 60; // 1 hour

// ครอบ cache() → เซ็น path เดียวกันซ้ำใน request เดียว (เช่น layout + welcome card) ยิงครั้งเดียว
export const getSignedUrl = cache(async function getSignedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  try {
    const admin = createAdminClient();
    const { data } = await admin.storage.from(MEDIA_BUCKET).createSignedUrl(path, TTL);
    return data?.signedUrl ?? null;
  } catch (e) {
    // อย่าให้การเซ็น URL รูปที่ล้มเหลว ทำให้ทั้งหน้าพัง (จอขาว)
    console.error("getSignedUrl failed:", (e as Error).message);
    return null;
  }
});

/**
 * เหมือน getSignedUrl แต่ cache **ข้าม request** — สำหรับรูปที่ถูกเซ็นซ้ำ ๆ ทุกครั้งที่เปลี่ยนหน้า
 * (รูปโปรไฟล์บน sidebar เป็นตัวหลัก: layout รันใหม่ทุก navigation = ยิง Supabase Storage ทุกครั้ง)
 *
 * ⚠️ "revalidate 30 นาที < อายุลายเซ็น 60 นาที" **ไม่ได้แปลว่าปลอดภัยเอง** — unstable_cache เป็น
 * stale-while-revalidate: ค่าที่เก่ากว่า revalidate จะถูกเสิร์ฟกลับไปก่อนแล้วค่อยรีเฟรชเบื้องหลัง
 * ถ้าไม่มีใครเปิดเว็บนานเกิน 1 ชม. (เช่นเช้าวันถัดไป) คำขอแรกจะได้โทเคนที่หมดอายุแล้ว = รูปไม่ขึ้น
 * (บั๊กคลาสเดียวกับที่ทำโลโก้ผู้ให้บริการหายทั้งหน้า /vendors เมื่อ 2569-09-17)
 * → จึงเก็บ "เวลาหมดอายุจริง" ไว้คู่กับ URL แล้วเช็กตอนอ่านทุกครั้ง ใกล้หมด/หมดแล้วเซ็นใหม่สดทันที
 *
 * invalidation: ไม่ต้องทำอะไรในกรณีปกติ เพราะอัปโหลดรูปใหม่ = `photoPath` เปลี่ยน = cache key เปลี่ยน
 * (ดู uploadEmployeePhoto ใน actions/media.ts ที่เขียน path ใหม่ทุกครั้ง ไม่ทับของเดิม)
 *
 * ⚠️ signed URL คือ "ใบเบิกทาง" ที่ใครถือก็เปิดได้ และ unstable_cache เป็น cache ที่แชร์กันทั้งระบบ
 * → คนละ user ที่ขอ path เดียวกันจะได้ URL เดียวกัน ซึ่งเป็นพฤติกรรมเดิมอยู่แล้ว (path เดียวกัน
 * = ไฟล์เดียวกัน) แต่ห้ามเอาไปใช้กับเอกสารส่วนตัวรายคนโดยไม่คิดเรื่องนี้ใหม่
 */
export async function getCachedSignedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  // เซ็นไม่สำเร็จ (Storage สะดุด) ต้อง throw ไม่ใช่คืน null — unstable_cache ไม่เก็บผลที่ throw
  // แต่เก็บ null ไว้เต็ม 30 นาที (เดิมรูปโปรไฟล์หายไปครึ่งชั่วโมงจากการสะดุดครั้งเดียว)
  const hit = await unstable_cache(
    async () => {
      const url = await getSignedUrl(path);
      if (!url) throw new Error("sign failed");
      return { url, expiresAt: Date.now() + TTL * 1000 };
    },
    ["signed-url", path],
    { revalidate: 60 * 30, tags: [`signed-url:${path}`] },
  )().catch(() => null);
  if (!hit) return null;
  // เผื่อเวลาไว้ 5 นาที — กันเคสที่โทเคนหมดอายุระหว่างที่หน้ายังเปิดค้างอยู่
  if (hit.expiresAt - Date.now() < 5 * 60 * 1000) return getSignedUrl(path);
  return hit.url;
}

/** Batch sign many paths → map of path → signed URL. */
export async function getSignedUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  try {
    const admin = createAdminClient();
    const { data } = await admin.storage.from(MEDIA_BUCKET).createSignedUrls(unique, TTL);
    const out: Record<string, string> = {};
    data?.forEach((d) => { if (d.signedUrl && d.path) out[d.path] = d.signedUrl; });
    return out;
  } catch (e) {
    console.error("getSignedUrls failed:", (e as Error).message);
    return {};
  }
}

/**
 * map แบบ "path → path" สำหรับส่งเข้าตัวประกอบแถว (เช่น toRow ของกระดานคำร้อง) **ตอนอยู่ข้างใน
 * unstable_cache** — แถวที่ได้จะยังถือ "path" ของไฟล์ไว้ ไม่ใช่ signed URL
 *
 * ⚠️ signed URL มีอายุแค่ TTL ข้างบน (1 ชม.) แต่ unstable_cache เก็บค่าที่เซ็นแล้วข้ามคำขอ/ข้าม
 * deployment และเป็น stale-while-revalidate — เซ็นไว้ข้างใน cache แล้วพอหน้านั้นไม่มีคนเปิดนานเกิน
 * 1 ชม. คำขอแรกที่กลับมาเปิดจะได้โทเคนที่หมดอายุไปแล้ว รูป/ไฟล์แนบจึงโหลดไม่ขึ้นโดยไม่มี error ให้เห็น
 * (บั๊กจริงที่เจอบนหน้า /vendors 2569-09-17) — ให้เซ็นด้วย signRowAttachments() นอก cache เสมอ
 */
export function keepAttachmentPaths(paths: string[]): Record<string, string> {
  return Object.fromEntries([...new Set(paths.filter(Boolean))].map((p) => [p, p]));
}

/**
 * เซ็น signed URL ให้แถวที่ยังถือ path อยู่ (คู่กับ keepAttachmentPaths) — **ต้องเรียกนอก
 * unstable_cache เสมอ** ยิง Storage ครั้งเดียวแบบ batch ต่อคำขอ
 */
export async function signRowAttachments<T extends { attachments: (string | null)[] }>(rows: T[]): Promise<T[]> {
  const signed = await getSignedUrls(rows.flatMap((r) => r.attachments).filter((p): p is string => !!p));
  return rows.map((r) => ({ ...r, attachments: r.attachments.map((p) => (p ? signed[p] ?? null : null)) }));
}
