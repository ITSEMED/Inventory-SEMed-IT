import "server-only";
import { createClient } from "@supabase/supabase-js";
export { MEDIA_BUCKET } from "@/lib/media-bucket";

/**
 * Service-role Supabase client for privileged server-side operations
 * (Storage upload/download/remove, signed URLs). NEVER import from client code.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}
