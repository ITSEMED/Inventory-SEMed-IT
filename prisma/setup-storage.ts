/**
 * Create the private Supabase Storage bucket for asset media.
 *   tsx prisma/setup-storage.ts
 * Idempotent — safe to re-run.
 */
import { createClient } from "@supabase/supabase-js";

const BUCKET = "asset-media";

async function main() {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const { data: buckets, error: listErr } = await admin.storage.listBuckets();
  if (listErr) { console.error("❌ listBuckets:", listErr.message); process.exit(1); }

  if (buckets?.some((b) => b.name === BUCKET)) {
    console.log(`✅ bucket "${BUCKET}" มีอยู่แล้ว`);
    return;
  }

  const { error } = await admin.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: "10MB",
    allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"],
  });
  if (error) { console.error("❌ createBucket:", error.message); process.exit(1); }
  console.log(`✅ สร้าง bucket "${BUCKET}" (private) เรียบร้อย`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
