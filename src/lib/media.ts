import "server-only";
import { cache } from "react";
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
