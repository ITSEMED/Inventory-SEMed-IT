import "server-only";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";

/**
 * Best-effort removal of media files from the `asset-media` bucket.
 * Used by delete/purge paths to prevent orphaned files leaking storage quota.
 * Never throws — a failed file delete must not roll back the DB delete.
 */
export async function purgeMedia(paths: (string | null | undefined)[]): Promise<number> {
  const clean = [...new Set(paths.filter((p): p is string => !!p))];
  if (clean.length === 0) return 0;
  try {
    await createAdminClient().storage.from(MEDIA_BUCKET).remove(clean);
    return clean.length;
  } catch (e) {
    console.error("purgeMedia failed:", (e as Error).message);
    return 0;
  }
}
