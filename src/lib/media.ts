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
 * TTL 30 นาที < อายุลายเซ็น 60 นาที — URL ที่หยิบจาก cache จึงไม่มีทางใกล้หมดอายุ
 *
 * invalidation: ไม่ต้องทำอะไรในกรณีปกติ เพราะอัปโหลดรูปใหม่ = `photoPath` เปลี่ยน = cache key เปลี่ยน
 * (ดู uploadEmployeePhoto ใน actions/media.ts ที่เขียน path ใหม่ทุกครั้ง ไม่ทับของเดิม)
 *
 * ⚠️ signed URL คือ "ใบเบิกทาง" ที่ใครถือก็เปิดได้ และ unstable_cache เป็น cache ที่แชร์กันทั้งระบบ
 * → คนละ user ที่ขอ path เดียวกันจะได้ URL เดียวกัน ซึ่งเป็นพฤติกรรมเดิมอยู่แล้ว (path เดียวกัน
 * = ไฟล์เดียวกัน) แต่ห้ามเอาไปใช้กับเอกสารส่วนตัวรายคนโดยไม่คิดเรื่องนี้ใหม่
 */
export function getCachedSignedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return Promise.resolve(null);
  return unstable_cache(
    () => getSignedUrl(path),
    ["signed-url", path],
    { revalidate: 60 * 30, tags: [`signed-url:${path}`] },
  )();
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
